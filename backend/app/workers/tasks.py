import asyncio
import logging

from arq.connections import RedisSettings
from sqlalchemy import delete, select

from app.core.config import get_settings
from app.core.db import AsyncSessionLocal
from app.core.security import decrypt_secret
from app.models.database import EvidenceRecord, EvidenceRelationship, GitHubRepoCache, Resume, ResumeVersion, TailorJob, User
from app.schemas.resume import GitHubRepoMatch, ResumeSchema
from app.services.ats_scorer import extract_jd_keywords, score_resume_against_jd
from app.services.github_service import fetch_github_repos, rank_repos_for_jd
from app.services.tailor_engine import generate_tailored_resume
from app.services.evidence_graph import build_github_evidence, build_resume_evidence
from app.ai_engine.provider_credentials import get_active_provider_key

logger = logging.getLogger(__name__)
settings = get_settings()


async def execute_analysis_job(ctx: dict, job_id: str, github_username: str = "") -> None:
    """Background task: fetch GitHub repos, compute ATS score, missing keywords, and rank repos."""
    async with AsyncSessionLocal() as db:
        job = await db.get(TailorJob, job_id)
        if not job:
            return
        try:
            job.status = "processing"
            job.progress_message = "Extracting job description keywords..."
            await db.commit()

            resume = await db.get(Resume, job.resume_id)
            user = await db.get(User, job.user_id)
            if not resume or not user:
                raise ValueError("Resume or user not found.")

            parsed_resume = ResumeSchema.model_validate(resume.parsed_json)
            ai_api_key = await get_active_provider_key(db, user.id, "gemini")

            # Fetch / load GitHub repos if username or OAuth token is available
            gh_user = github_username or user.github_username or ""
            gh_token = decrypt_secret(user.github_access_token_enc or "")
            raw_repos: list[dict] = []

            if gh_token or gh_user:
                job.progress_message = "Inspecting GitHub repositories and tech stacks..."
                await db.commit()
                try:
                    raw_repos = await fetch_github_repos(
                        username=gh_user,
                        access_token=gh_token,
                        cache_scope=user.id,
                    )
                except Exception as gh_exc:
                    logger.warning("GitHub fetch warning for job %s: %s", job_id, gh_exc)
                    # Fallback to cached repos in DB if available
                    cached_rows = (
                        await db.scalars(select(GitHubRepoCache).where(GitHubRepoCache.user_id == user.id))
                    ).all()
                    raw_repos = [
                        {
                            "repo_full_name": r.repo_full_name,
                            "name": r.name,
                            "html_url": r.html_url,
                            "description": r.description,
                            "primary_language": r.primary_language,
                            "detected_stack": r.detected_stack_json,
                            "readme_excerpt": r.readme_excerpt,
                            "stars": r.stars,
                        }
                        for r in cached_rows
                    ]

            jd_kw = await extract_jd_keywords(job.job_description, api_key=ai_api_key)
            all_jd_terms = (
                jd_kw.required_skills
                + jd_kw.tools_and_frameworks
                + jd_kw.preferred_skills
                + jd_kw.domain_terms
            )
            ranked_repos = rank_repos_for_jd(
                raw_repos,
                job.job_description,
                all_jd_terms,
                target_role=job.target_role or "",
            )

            job.progress_message = "Scoring resume against job description..."
            await db.commit()

            ats_analysis = await score_resume_against_jd(
                resume=parsed_resume,
                job_description=job.job_description,
                github_repos=ranked_repos,
            )

            job.ats_analysis_json = ats_analysis.model_dump()
            job.matched_projects_json = [r.model_dump() for r in ranked_repos[:8]]
            await db.execute(delete(EvidenceRecord).where(EvidenceRecord.tailor_job_id == job.id))
            evidence_payloads = build_resume_evidence(parsed_resume) + build_github_evidence(ranked_repos[:8])
            evidence_rows: list[EvidenceRecord] = []
            for evidence in evidence_payloads:
                row = EvidenceRecord(user_id=user.id, tailor_job_id=job.id, **evidence)
                db.add(row)
                evidence_rows.append(row)
            await db.flush()
            for evidence in evidence_rows:
                requirement_id = evidence.claim_text.lower().strip()[:36]
                db.add(EvidenceRelationship(
                    user_id=user.id,
                    requirement_id=requirement_id,
                    evidence_id=evidence.id,
                    match_status="matched" if evidence.category != "unverified" else "unsupported",
                    match_basis=evidence.source_type,
                ))
            job.status = "analyzed"
            job.progress_message = "Analysis complete."
            await db.commit()
        except Exception as exc:
            logger.exception("Analysis job %s failed", job_id)
            job.status = "failed"
            job.error_message = str(exc)
            job.progress_message = "Analysis failed."
            await db.commit()


async def execute_tailor_job(
    ctx: dict,
    job_id: str,
    selected_github_repos: list[str],
    confirmed_skills: list[str],
    preserve_existing_projects: bool = False,
) -> None:
    """Background task: generate strictly grounded tailored resume and recompute ATS score."""
    async with AsyncSessionLocal() as db:
        job = await db.get(TailorJob, job_id)
        if not job:
            return
        try:
            job.status = "tailoring"
            job.progress_message = "Tailoring resume with zero-hallucination verification..."
            await db.commit()

            resume = await db.get(Resume, job.resume_id)
            if not resume:
                raise ValueError("Resume not found.")
            old_resume = ResumeSchema.model_validate(resume.parsed_json)
            user = await db.get(User, job.user_id)
            if not user:
                raise ValueError("User not found.")
            ai_api_key = await get_active_provider_key(db, user.id, "gemini")

            matched_all = [GitHubRepoMatch.model_validate(r) for r in (job.matched_projects_json or [])]
            selected_set = set(selected_github_repos)
            selected_repos = [r for r in matched_all if r.repo_full_name in selected_set]

            jd_kw = await extract_jd_keywords(job.job_description, api_key=ai_api_key)
            all_jd_terms = jd_kw.required_skills + jd_kw.tools_and_frameworks + jd_kw.preferred_skills + jd_kw.domain_terms

            tailored, grounding_report = await generate_tailored_resume(
                old_resume=old_resume,
                job_description=job.job_description,
                selected_repos=selected_repos,
                confirmed_skills=confirmed_skills,
                preserve_existing_projects=preserve_existing_projects,
                jd_keywords=all_jd_terms,
                api_key=ai_api_key,
            )

            job.progress_message = "Re-evaluating ATS score on tailored resume..."
            await db.commit()

            after_ats = await score_resume_against_jd(
                resume=tailored,
                job_description=job.job_description,
                github_repos=selected_repos,
            )

            job.tailored_resume_json = tailored.model_dump()
            job.grounding_report_json = grounding_report.model_dump()
            job.after_ats_analysis_json = after_ats.model_dump()
            db.add(
                ResumeVersion(
                    user_id=job.user_id,
                    resume_id=job.resume_id,
                    tailor_job_id=job.id,
                    name="Tailored Resume",
                    kind="tailored",
                    resume_json=tailored.model_dump(),
                    ats_score=after_ats.overall_score,
                    grounding_json=grounding_report.model_dump(),
                )
            )
            job.status = "completed"
            job.progress_message = "Tailored resume ready!"
            await db.commit()
        except Exception as exc:
            logger.exception("Tailor job %s failed", job_id)
            job.status = "failed"
            job.error_message = str(exc)
            job.progress_message = "Tailoring failed."
            await db.commit()


async def enqueue_job(func_name: str, *args) -> None:
    """Dispatch to ARQ Redis worker in production, or asyncio task in LOCAL_DEV_MODE."""
    if settings.LOCAL_DEV_MODE:
        if func_name == "execute_analysis_job":
            asyncio.create_task(execute_analysis_job({}, *args))
        elif func_name == "execute_tailor_job":
            asyncio.create_task(execute_tailor_job({}, *args))
        return

    from arq import create_pool

    pool = await create_pool(RedisSettings.from_dsn(settings.REDIS_URL))
    await pool.enqueue_job(func_name, *args)
    await pool.close()


class WorkerSettings:
    functions = [execute_analysis_job, execute_tailor_job]
    redis_settings = RedisSettings.from_dsn(settings.REDIS_URL)
    max_jobs = 20
    job_timeout = 180

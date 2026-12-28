import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.db import AsyncSessionLocal, get_db
from app.models.database import EvidenceRecord, Resume, ResumeVersion, StructuredJobProfile, TailorJob, User
from app.schemas.resume import AnalyzeRequest, GitHubRepoMatch, ResumeSchema, TailorRequest
from app.services.job_profile import extract_job_profile
from app.services.ats_scorer import score_resume_against_jd
from app.services.exporter import export_resume_docx, export_resume_pdf
from app.services.github_service import GitHubServiceError, validate_github_user
from app.ai_engine.provider_credentials import get_active_provider_key
from app.workers.tasks import enqueue_job

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.post("/profiles/analyze")
async def analyze_job_profile(
    body: AnalyzeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    api_key = await get_active_provider_key(db, user.id, "gemini")
    profile = await extract_job_profile(body.job_description, body.target_role, api_key=api_key)
    job_profile = StructuredJobProfile(
        user_id=user.id,
        job_title=profile.job_title,
        profile_json=profile.model_dump(),
    )
    db.add(job_profile)
    await db.commit()
    await db.refresh(job_profile)
    return {"profile_id": job_profile.id, "profile": profile.model_dump()}


@router.get("")
async def list_jobs(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all previous resume analysis/tailor tasks for the ChatGPT-style history sidebar."""
    rows = (
        await db.scalars(
            select(TailorJob)
            .where(TailorJob.user_id == user.id)
            .order_by(desc(TailorJob.created_at))
            .limit(50)
        )
    ).all()
    items = []
    for j in rows:
        before_score = (j.ats_analysis_json or {}).get("overall_score")
        after_score = (j.after_ats_analysis_json or {}).get("overall_score")
        candidate_name = ((j.tailored_resume_json or {}).get("contact") or {}).get("full_name") or ""
        items.append(
            {
                "job_id": j.id,
                "target_role": j.target_role or "Untitled Role",
                "candidate_name": candidate_name,
                "status": j.status,
                "before_score": before_score,
                "after_score": after_score,
                "created_at": j.created_at.isoformat(),
            }
        )
    return {"jobs": items}


@router.post("/analyze")
async def start_analysis_job(
    body: AnalyzeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    resume = await db.get(Resume, body.resume_id)
    if not resume or resume.user_id != user.id:
        raise HTTPException(status_code=404, detail="Resume not found.")

    gh_user = body.github_username.strip().lstrip("@") or (user.github_username or "").strip().lstrip("@")
    if not gh_user:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid GitHub profile name before starting the analysis.",
        )
    try:
        info = await validate_github_user(gh_user)
        gh_user = info.get("username", gh_user)
    except GitHubServiceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if not user.github_username:
        user.github_username = gh_user

    job = TailorJob(
        user_id=user.id,
        resume_id=resume.id,
        target_role=body.target_role.strip(),
        job_description=body.job_description.strip(),
        status="queued",
        progress_message="Queued for ATS & GitHub analysis...",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    api_key = await get_active_provider_key(db, user.id, "gemini")
    profile = await extract_job_profile(body.job_description, body.target_role, api_key=api_key)
    db.add(
        StructuredJobProfile(
            user_id=user.id,
            tailor_job_id=job.id,
            job_title=profile.job_title,
            profile_json=profile.model_dump(),
        )
    )
    db.add(
        ResumeVersion(
            user_id=user.id,
            resume_id=resume.id,
            tailor_job_id=job.id,
            name="Original Resume",
            kind="original",
            resume_json=resume.parsed_json,
            ats_score=None,
        )
    )
    await db.commit()

    await enqueue_job("execute_analysis_job", job.id, gh_user)
    return {"job_id": job.id, "status": job.status}


@router.post("/tailor")
async def start_tailor_job(
    body: TailorRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, body.job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    if job.status not in {"analyzed", "completed"}:
        raise HTTPException(status_code=400, detail=f"Job must be analyzed first (current status: {job.status}).")

    job.status = "queued"
    job.progress_message = "Queued for grounded resume tailoring..."
    await db.commit()

    await enqueue_job(
        "execute_tailor_job",
        job.id,
        body.selected_github_repos,
        body.confirmed_skills,
        body.preserve_existing_projects,
    )
    return {"job_id": job.id, "status": job.status}


@router.get("/{job_id}")
async def get_job_status(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")

    return {
        "job_id": job.id,
        "status": job.status,
        "progress_message": job.progress_message,
        "error_message": job.error_message,
        "ats_analysis": job.ats_analysis_json,
        "matched_projects": job.matched_projects_json,
        "tailored_resume": job.tailored_resume_json,
        "after_ats_analysis": job.after_ats_analysis_json,
        "grounding_report": job.grounding_report_json,
    }


@router.get("/{job_id}/evidence")
async def get_job_evidence(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    rows = (
        await db.scalars(
            select(EvidenceRecord)
            .where(EvidenceRecord.user_id == user.id, EvidenceRecord.tailor_job_id == job_id)
            .order_by(desc(EvidenceRecord.created_at))
        )
    ).all()
    profile = await db.scalar(
        select(StructuredJobProfile).where(
            StructuredJobProfile.user_id == user.id,
            StructuredJobProfile.tailor_job_id == job_id,
        )
    )
    return {
        "job_profile": profile.profile_json if profile else None,
        "evidence": [
            {
                "evidence_id": row.id,
                "category": row.category,
                "claim_type": row.claim_type,
                "claim_text": row.claim_text,
                "source_type": row.source_type,
                "source_id": row.source_id,
                "confidence": row.confidence,
                "metadata": row.metadata_json,
            }
            for row in rows
        ],
    }


@router.get("/{job_id}/stream")
async def stream_job_status(
    job_id: str,
    user: User = Depends(get_current_user),
):
    """Server-Sent Events stream for real-time job progress."""
    async def event_generator():
        last_payload = ""
        for _ in range(120):
            async with AsyncSessionLocal() as session:
                job = await session.get(TailorJob, job_id)
                if not job or job.user_id != user.id:
                    yield f"data: {json.dumps({'status': 'error', 'error_message': 'Job not found'})}\n\n"
                    return
                payload = json.dumps(
                    {
                        "status": job.status,
                        "progress_message": job.progress_message,
                        "error_message": job.error_message,
                    }
                )
                if payload != last_payload:
                    yield f"data: {payload}\n\n"
                    last_payload = payload
                if job.status in {"analyzed", "completed", "failed"}:
                    return
            await asyncio.sleep(0.8)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/{job_id}/versions")
async def list_resume_versions(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    rows = (
        await db.scalars(
            select(ResumeVersion)
            .where(ResumeVersion.user_id == user.id, ResumeVersion.tailor_job_id == job_id)
            .order_by(desc(ResumeVersion.created_at))
        )
    ).all()
    return {
        "versions": [
            {
                "version_id": row.id,
                "name": row.name,
                "kind": row.kind,
                "ats_score": row.ats_score,
                "created_at": row.created_at.isoformat(),
            }
            for row in rows
        ]
    }


@router.get("/{job_id}/versions/compare")
async def compare_resume_versions(
    job_id: str,
    left: str = Query(..., min_length=1),
    right: str = Query(..., min_length=1),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    left_row = await db.get(ResumeVersion, left)
    right_row = await db.get(ResumeVersion, right)
    if (
        not left_row or not right_row
        or left_row.user_id != user.id or right_row.user_id != user.id
        or left_row.tailor_job_id != job_id or right_row.tailor_job_id != job_id
    ):
        raise HTTPException(status_code=404, detail="Resume version not found.")
    left_skills = set(left_row.resume_json.get("skills", []))
    right_skills = set(right_row.resume_json.get("skills", []))
    left_projects = {p.get("name", "") for p in left_row.resume_json.get("projects", [])}
    right_projects = {p.get("name", "") for p in right_row.resume_json.get("projects", [])}
    return {
        "left": {"version_id": left_row.id, "name": left_row.name, "ats_score": left_row.ats_score},
        "right": {"version_id": right_row.id, "name": right_row.name, "ats_score": right_row.ats_score},
        "skills": {
            "added": sorted(right_skills - left_skills),
            "removed": sorted(left_skills - right_skills),
        },
        "projects": {
            "added": sorted(right_projects - left_projects),
            "removed": sorted(left_projects - right_projects),
        },
        "left_grounding": left_row.grounding_json,
        "right_grounding": right_row.grounding_json,
    }


@router.post("/{job_id}/versions/{version_id}/restore")
async def restore_resume_version(
    job_id: str,
    version_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, job_id)
    version = await db.get(ResumeVersion, version_id)
    if not job or job.user_id != user.id or not version or version.user_id != user.id or version.tailor_job_id != job_id:
        raise HTTPException(status_code=404, detail="Resume version not found.")
    job.tailored_resume_json = dict(version.resume_json)
    job.after_ats_analysis_json = {
        **(job.after_ats_analysis_json or {}),
        "overall_score": version.ats_score or (job.after_ats_analysis_json or {}).get("overall_score", 0),
    }
    db.add(
        ResumeVersion(
            user_id=user.id,
            resume_id=job.resume_id,
            tailor_job_id=job.id,
            name=f"Restored: {version.name}",
            kind="restored",
            resume_json=dict(version.resume_json),
            ats_score=version.ats_score,
            grounding_json=version.grounding_json,
        )
    )
    await db.commit()
    return {"status": "restored", "tailored_resume": job.tailored_resume_json}


@router.put("/{job_id}/tailored")
async def update_tailored_resume(
    job_id: str,
    updated: ResumeSchema,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Allow the user to manually edit their tailored resume in the Studio and recompute ATS score."""
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")

    matched_repos = [GitHubRepoMatch.model_validate(r) for r in (job.matched_projects_json or [])]
    after_ats = await score_resume_against_jd(
        resume=updated,
        job_description=job.job_description,
        github_repos=matched_repos,
    )

    job.tailored_resume_json = updated.model_dump()
    job.after_ats_analysis_json = after_ats.model_dump()
    db.add(
        ResumeVersion(
            user_id=user.id,
            resume_id=job.resume_id,
            tailor_job_id=job.id,
            name="User Edited Version",
            kind="edited",
            resume_json=updated.model_dump(),
            ats_score=after_ats.overall_score,
            grounding_json=job.grounding_report_json,
        )
    )
    await db.commit()
    return {
        "status": "saved",
        "tailored_resume": job.tailored_resume_json,
        "after_ats_analysis": job.after_ats_analysis_json,
    }


@router.delete("/{job_id}")
async def delete_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a previous resume analysis/tailor task from history."""
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    await db.delete(job)
    await db.commit()
    return {"status": "deleted", "job_id": job_id}


@router.get("/{job_id}/export")
async def export_tailored_resume(
    job_id: str,
    format: str = Query(default="pdf", pattern="^(pdf|docx)$"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    if not job.tailored_resume_json:
        raise HTTPException(status_code=400, detail="Tailored resume has not been generated yet.")

    resume_obj = ResumeSchema.model_validate(job.tailored_resume_json)
    safe_name = (resume_obj.contact.full_name or "tailored_resume").replace(" ", "_")

    if format == "pdf":
        pdf_bytes = export_resume_pdf(resume_obj)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{safe_name}_ATS.pdf"'},
        )

    docx_bytes = export_resume_docx(resume_obj)
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}_ATS.docx"'},
    )

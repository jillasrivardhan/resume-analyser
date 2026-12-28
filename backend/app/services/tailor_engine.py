import json
import logging
import re
from typing import Sequence

from app.schemas.resume import (
    GeminiResumeSchema,
    GitHubRepoMatch,
    GroundingReportSchema,
    GroundingViolation,
    ProjectItem,
    ResumeSchema,
)
from app.services.ats_scorer import _canonical_variants, _resume_to_searchable_text
from app.services.gemini_client import (
    GeminiConfigurationError,
    GeminiGenerationError,
    generate_structured,
)

logger = logging.getLogger(__name__)


def _normalize(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def verify_and_enforce_grounding(
    tailored: ResumeSchema,
    old_resume: ResumeSchema,
    selected_repos: Sequence[GitHubRepoMatch],
    confirmed_skills: Sequence[str],
    jd_keywords: Sequence[str] | None = None,
    preserve_existing_projects: bool = False,
) -> tuple[ResumeSchema, GroundingReportSchema]:
    """
    Deterministic anti-hallucination verifier.
    Ensures zero fabricated companies, roles, dates, degrees, projects, or unverified skills.
    """
    violations: list[GroundingViolation] = []
    attributed_sources: set[str] = set()

    # 1. Always preserve exact contact, education, structure & extra sections from old_resume
    tailored.contact = old_resume.contact.model_copy(deep=True)
    tailored.education = [e.model_copy(deep=True) for e in old_resume.education]
    tailored.certifications = list(old_resume.certifications)
    tailored.section_order = list(old_resume.section_order)
    tailored.structure_mode = old_resume.structure_mode
    tailored.extra_sections = [s.model_copy(deep=True) for s in old_resume.extra_sections]
    if not tailored.skill_categories and old_resume.skill_categories:
        tailored.skill_categories = {k: list(v) for k, v in old_resume.skill_categories.items()}

    # 2. Verify Experience entries against old_resume.experience
    orig_exp_by_id = {e.source_id: e for e in old_resume.experience if e.source_id}
    orig_exp_pairs = {(_normalize(e.company), _normalize(e.title)): e for e in old_resume.experience}

    verified_exp = []
    for exp in tailored.experience:
        matched_orig = orig_exp_by_id.get(exp.source_id) or orig_exp_pairs.get(
            (_normalize(exp.company), _normalize(exp.title))
        )
        if not matched_orig:
            violations.append(
                GroundingViolation(
                    section="experience",
                    field=f"{exp.company} - {exp.title}",
                    detail="Experience entry not found in original resume.",
                    action_taken="Removed fabricated experience entry.",
                )
            )
            continue

        # Lock immutable factual fields to original values
        exp.source_id = matched_orig.source_id
        exp.company = matched_orig.company
        exp.title = matched_orig.title
        exp.start_date = matched_orig.start_date
        exp.end_date = matched_orig.end_date
        exp.location = matched_orig.location
        verified_exp.append(exp)
        attributed_sources.add(matched_orig.source_id or matched_orig.company)

    tailored.experience = verified_exp

    # 3. Verify Projects against old_resume.projects or selected_repos
    orig_proj_by_name = {_normalize(p.name): p for p in old_resume.projects}
    repo_by_full = {_normalize(r.repo_full_name): r for r in selected_repos}
    repo_by_name = {_normalize(r.name): r for r in selected_repos}

    verified_projects: list[ProjectItem] = []
    for proj in tailored.projects:
        key_id = _normalize(proj.source_id)
        key_name = _normalize(proj.name)

        if key_id in repo_by_full or key_name in repo_by_name:
            repo = repo_by_full.get(key_id) or repo_by_name[key_name]
            proj.source_type = "github"
            proj.source_id = repo.repo_full_name
            proj.url = repo.html_url
            verified_projects.append(proj)
            attributed_sources.add(f"github:{repo.repo_full_name}")
        elif preserve_existing_projects and key_name in orig_proj_by_name:
            orig_p = orig_proj_by_name[key_name]
            proj.source_type = "resume"
            proj.source_id = orig_p.source_id
            if not proj.url:
                proj.url = orig_p.url
            verified_projects.append(proj)
            attributed_sources.add(orig_p.source_id or orig_p.name)
        else:
            violations.append(
                GroundingViolation(
                    section="projects",
                    field=proj.name,
                    detail=(
                        "Original resume project excluded because user chose to include only selected GitHub projects."
                        if not preserve_existing_projects and key_name in orig_proj_by_name
                        else "Project not found in original resume or selected GitHub repositories."
                    ),
                    action_taken="Removed ungrounded or unselected project.",
                )
            )

    # Ensure every explicitly selected GitHub repository is present in the tailored resume
    included_repo_ids = {_normalize(p.source_id) for p in verified_projects if p.source_type == "github"}
    included_repo_names = {_normalize(p.name) for p in verified_projects if p.source_type == "github"}
    for repo in selected_repos:
        if _normalize(repo.repo_full_name) in included_repo_ids or _normalize(repo.name) in included_repo_names:
            continue
        bullets: list[str] = []
        if repo.description:
            desc = repo.description.strip().rstrip(".")
            bullets.append(f"{desc}.")
        if not bullets:
            bullets.append(
                f"Developed {repo.name} using {', '.join(repo.detected_stack[:4]) or repo.primary_language or 'Python'}."
            )
        verified_projects.append(
            ProjectItem(
                source_type="github",
                source_id=repo.repo_full_name,
                name=repo.name,
                url=repo.html_url,
                tech_stack=repo.detected_stack[:6],
                bullets=bullets[:3],
            )
        )
        attributed_sources.add(f"github:{repo.repo_full_name}")

    tailored.projects = verified_projects

    # 4. Verify Skills against union of (old_resume + selected_repos + confirmed_skills)
    evidence_corpus = _resume_to_searchable_text(old_resume).lower()
    for repo in selected_repos:
        evidence_corpus += " " + " ".join(
            [repo.name, repo.primary_language, " ".join(repo.detected_stack), repo.readme_excerpt]
        ).lower()
    confirmed_norm = {_normalize(s) for s in confirmed_skills if s.strip()}
    old_skills_norm = {_normalize(s) for s in old_resume.skills if s.strip()}

    verified_skills: list[str] = []
    seen_skills: set[str] = set()
    for skill in tailored.skills:
        s_clean = skill.strip()
        s_norm = _normalize(s_clean)
        if not s_norm or s_norm in seen_skills:
            continue

        variants = _canonical_variants(s_clean)
        is_grounded = (
            s_norm in old_skills_norm
            or s_norm in confirmed_norm
            or any(v in confirmed_norm for v in variants)
            or any(
                re.search(rf"(?<![a-z0-9]){re.escape(v)}(?![a-z0-9])", evidence_corpus)
                for v in variants
            )
        )
        if is_grounded:
            seen_skills.add(s_norm)
            verified_skills.append(s_clean)
        else:
            violations.append(
                GroundingViolation(
                    section="skills",
                    field=s_clean,
                    detail="Skill not evidenced in old resume, selected GitHub repos, or user-confirmed skills.",
                    action_taken="Stripped unverified skill.",
                )
            )

    # Ensure ALL original resume skills that match the JD are preserved (never dropped by LLM rewriting!)
    newly_added_skills: list[str] = []
    jd_kw_list = list(jd_keywords or [])
    for old_skill in old_resume.skills:
        o_clean = old_skill.strip()
        o_norm = _normalize(o_clean)
        if not o_clean or o_norm in seen_skills:
            continue
        # Preserve original skill if it matches any JD keyword or keep core skills
        matches_jd = not jd_kw_list or any(
            _normalize(kw) in _canonical_variants(o_clean) or _normalize(o_clean) in _canonical_variants(kw)
            for kw in jd_kw_list
        )
        if matches_jd:
            seen_skills.add(o_norm)
            verified_skills.append(o_clean)
            attributed_sources.add(f"old_resume:{o_clean}")

    # Ensure JD keywords evidenced in selected GitHub repos are automatically included!
    if jd_kw_list and selected_repos:
        gh_corpus = " ".join(
            " ".join([r.name, r.description, r.primary_language, " ".join(r.detected_stack), r.readme_excerpt])
            for r in selected_repos
        ).lower()
        for kw in jd_kw_list:
            kw_clean = kw.strip()
            kw_norm = _normalize(kw_clean)
            if not kw_clean or kw_norm in seen_skills:
                continue
            if any(re.search(rf"(?<![a-z0-9]){re.escape(v)}(?![a-z0-9])", gh_corpus) for v in _canonical_variants(kw_clean)):
                seen_skills.add(kw_norm)
                verified_skills.append(kw_clean)
                newly_added_skills.append(kw_clean)
                attributed_sources.add(f"github_evidenced:{kw_clean}")

    # Ensure user-confirmed skills are included if not already present
    for c_skill in confirmed_skills:
        c_clean = c_skill.strip()
        c_norm = _normalize(c_clean)
        if c_clean and c_norm not in seen_skills:
            seen_skills.add(c_norm)
            verified_skills.append(c_clean)
            newly_added_skills.append(c_clean)
            attributed_sources.add(f"user_confirmed:{c_clean}")

    if newly_added_skills and tailored.skill_categories:
        existing_cat = tailored.skill_categories.get("Additional Verified Skills", [])
        dedup_cat = list(dict.fromkeys(existing_cat + newly_added_skills))
        tailored.skill_categories["Additional Verified Skills"] = dedup_cat

    tailored.skills = verified_skills

    return tailored, GroundingReportSchema(
        verified=len(violations) == 0,
        violations=violations,
        attributed_sources=sorted(attributed_sources),
    )


def _deterministic_fallback_tailor(
    old_resume: ResumeSchema,
    job_description: str,
    selected_repos: Sequence[GitHubRepoMatch],
    confirmed_skills: Sequence[str],
    preserve_existing_projects: bool,
) -> ResumeSchema:
    """Offline fallback tailoring when Gemini API key is not configured."""
    tailored = old_resume.model_copy(deep=True)
    if not preserve_existing_projects:
        tailored.projects = []

    existing_names = {_normalize(p.name) for p in tailored.projects}
    for repo in selected_repos:
        if _normalize(repo.name) not in existing_names:
            bullets: list[str] = []
            if repo.description:
                desc = repo.description.strip().rstrip(".")
                bullets.append(f"{desc}.")
            if repo.readme_excerpt:
                # Extract up to 2 clean, natural sentences from README (skipping markdown headers/badges)
                clean_lines = [
                    l.strip(" -*#`")
                    for l in repo.readme_excerpt.splitlines()
                    if l.strip() and not l.strip().startswith(("!", "[", "#", "```", "|")) and len(l.strip()) > 25
                ]
                for cl in clean_lines[:2]:
                    if cl not in bullets and len(cl) < 220:
                        bullets.append(cl if cl.endswith(".") else f"{cl}.")
            if not bullets:
                bullets.append(f"Developed {repo.name} using {', '.join(repo.detected_stack[:4]) or repo.primary_language or 'Python'}.")

            tailored.projects.append(
                ProjectItem(
                    source_type="github",
                    source_id=repo.repo_full_name,
                    name=repo.name,
                    url=repo.html_url,
                    tech_stack=repo.detected_stack[:6],
                    bullets=bullets[:3],
                )
            )

    # Merge verified skills from GitHub + confirmed skills
    seen = {_normalize(s) for s in tailored.skills}
    jd_lower = job_description.lower()
    for repo in selected_repos:
        for tech in repo.detected_stack:
            if _normalize(tech) not in seen and tech.lower() in jd_lower:
                seen.add(_normalize(tech))
                tailored.skills.append(tech)
    for skill in confirmed_skills:
        if skill.strip() and _normalize(skill) not in seen:
            seen.add(_normalize(skill))
            tailored.skills.append(skill.strip())

    return tailored


async def generate_tailored_resume(
    old_resume: ResumeSchema,
    job_description: str,
    selected_repos: Sequence[GitHubRepoMatch],
    confirmed_skills: Sequence[str],
    preserve_existing_projects: bool = False,
    jd_keywords: Sequence[str] | None = None,
    api_key: str | None = None,
) -> tuple[ResumeSchema, GroundingReportSchema]:
    """Generate a tailored ATS-friendly resume and enforce strict zero-hallucination grounding."""
    repos_payload = [
        {
            "repo_full_name": r.repo_full_name,
            "name": r.name,
            "url": r.html_url,
            "description": r.description,
            "detected_stack": r.detected_stack,
            "readme_excerpt": r.readme_excerpt[:1000],
        }
        for r in selected_repos
    ]

    prompt = f"""You are an expert ATS Resume Writer. Tailor the candidate's resume for the target Job Description.

STRICT TRUTHFULNESS RULES (ZERO HALLUCINATION):
1. NEVER invent fake companies, job titles, employment dates, degrees, or fabricated metrics/numbers.
2. You may rewrite the Professional Summary and rephrase existing experience bullets to sound natural, concise, and human-written (not robotic AI boilerplate), highlighting relevant JD keywords ONLY when truthful.
3. Include ALL selected GitHub repositories below in the `projects` array with `source_type="github"`, `source_id` set to `repo_full_name`, `url` set to the repo URL, and 2-4 concise, natural, ATS-friendly bullet points grounded strictly in the repo's description, detected_stack, and readme_excerpt.
4. For `skills` and `skill_categories`: MUST preserve every JD-relevant skill already in the original resume, MUST include every JD-relevant skill evidenced in the selected GitHub repositories, and MUST include every skill in `user_confirmed_skills`. Do NOT add any skill NOT present in those three sources.
5. Keep `preserve_existing_projects={preserve_existing_projects}`. If false, include ONLY the selected GitHub repositories in `projects`.

TARGET JD KEYWORDS TO COVER (when grounded in resume / GitHub / confirmed skills):
{json.dumps(list(jd_keywords or []))}

ORIGINAL RESUME JSON:
{json.dumps(old_resume.model_dump(), indent=2)}

SELECTED GITHUB REPOSITORIES:
{json.dumps(repos_payload, indent=2)}

USER CONFIRMED SKILLS (honestly confirmed by candidate):
{json.dumps(list(confirmed_skills))}

TARGET JOB DESCRIPTION:
{job_description[:10000]}
"""
    try:
        candidate_gemini = await generate_structured(
            prompt=prompt,
            response_model=GeminiResumeSchema,
            system_instruction=(
                "You are a strictly truthful, human-sounding ATS resume tailoring engine. "
                "Never fabricate experience, metrics, or unverified skills."
            ),
            temperature=0.2,
            api_key=api_key,
        )
        candidate = candidate_gemini.to_resume_schema()
    except (GeminiConfigurationError, GeminiGenerationError) as exc:
        logger.warning("Gemini resume tailoring unavailable; using local tailoring: %s", exc)
        candidate = _deterministic_fallback_tailor(
            old_resume=old_resume,
            job_description=job_description,
            selected_repos=selected_repos,
            confirmed_skills=confirmed_skills,
            preserve_existing_projects=preserve_existing_projects,
        )

    return verify_and_enforce_grounding(
        tailored=candidate,
        old_resume=old_resume,
        selected_repos=selected_repos,
        confirmed_skills=confirmed_skills,
        jd_keywords=jd_keywords,
        preserve_existing_projects=preserve_existing_projects,
    )

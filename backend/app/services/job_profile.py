import re

from app.schemas.resume import JobProfileSchema, JobRequirement
from app.services.ats_scorer import ExtractedJDKeywords, extract_jd_keywords


async def extract_job_profile(
    job_description: str,
    target_role: str = "",
    api_key: str | None = None,
) -> JobProfileSchema:
    extracted: ExtractedJDKeywords = await extract_jd_keywords(job_description, api_key=api_key)
    lower = job_description.lower()
    lines = [line.strip() for line in job_description.splitlines() if line.strip()]

    experience_requirements = [
        line for line in lines
        if re.search(r"\b\d+\s*\+?\s*(?:years?|yrs?)\b", line, re.I)
    ][:8]
    education_requirements = [
        line for line in lines
        if re.search(r"\b(?:bachelor|master|phd|doctorate|degree|b\.?s\.?|m\.?s\.?)\b", line, re.I)
    ][:8]
    responsibilities = [
        re.sub(r"^[\s\-*•]+", "", line)
        for line in lines
        if re.search(r"\b(?:will|responsible|develop|build|design|lead|maintain|collaborate)\b", line, re.I)
    ][:12]

    preferred_markers = ("preferred", "nice to have", "bonus", "optional", "desirable")
    soft_skills = [
        term for term in ("communication", "leadership", "teamwork", "problem solving", "collaboration")
        if term in lower
    ]
    domain_terms = [term for term in extracted.domain_terms if term]

    requirements: list[JobRequirement] = []
    requirements.extend(
        JobRequirement(name=name, category="required_skill", required=True)
        for name in extracted.required_skills
    )
    requirements.extend(
        JobRequirement(name=name, category="preferred_skill", required=False)
        for name in extracted.preferred_skills
    )
    requirements.extend(
        JobRequirement(name=name, category="tool", required=True)
        for name in extracted.tools_and_frameworks
    )
    requirements.extend(
        JobRequirement(name=name, category="domain", required=True)
        for name in domain_terms
    )

    first_line = lines[0][:255] if lines else ""
    title = target_role.strip() or first_line
    if len(title) > 255:
        title = title[:255]

    return JobProfileSchema(
        job_title=title,
        required_skills=extracted.required_skills,
        preferred_skills=extracted.preferred_skills,
        tools_and_technologies=extracted.tools_and_frameworks,
        soft_skills=soft_skills,
        experience_requirements=experience_requirements,
        education_requirements=education_requirements,
        responsibilities=responsibilities,
        domain_knowledge=domain_terms,
        requirements=requirements,
    )

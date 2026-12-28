import hashlib
import logging
import re
from datetime import date
from typing import Iterable

from pydantic import BaseModel, Field

from app.core.redis import cache_get_json, cache_set_json
from app.schemas.resume import (
    ATSAnalysisSchema,
    ATSBreakdown,
    ExperienceMatchInfo,
    GitHubRepoMatch,
    MissingKeywordItem,
    ResumeSchema,
)
from app.services.gemini_client import (
    GeminiConfigurationError,
    GeminiGenerationError,
    generate_structured,
)

logger = logging.getLogger(__name__)

KEYWORD_ALIASES: dict[str, set[str]] = {
    "kubernetes": {"kubernetes", "k8s"},
    "postgresql": {"postgresql", "postgres", "psql"},
    "javascript": {"javascript", "js", "ecmascript"},
    "typescript": {"typescript", "ts"},
    "python": {"python", "py"},
    "react": {"react", "reactjs", "react.js"},
    "next.js": {"next.js", "nextjs", "next"},
    "node.js": {"node.js", "nodejs", "node"},
    "fastapi": {"fastapi"},
    "docker": {"docker", "containers", "containerization"},
    "aws": {"aws", "amazon web services"},
    "gcp": {"gcp", "google cloud", "google cloud platform"},
    "ci/cd": {"ci/cd", "cicd", "github actions", "gitlab ci", "jenkins"},
    "redis": {"redis"},
    "graphql": {"graphql"},
    "rest api": {"rest", "rest api", "restful", "restful api"},
    "sql": {"sql", "mysql", "postgresql", "sqlite"},
    "tailwind css": {"tailwind", "tailwindcss", "tailwind css"},
    "git": {"git", "github", "gitlab"},
    "machine learning": {"machine learning", "ml", "scikit-learn", "pytorch", "tensorflow"},
    "generative ai": {"generative ai", "genai", "gen ai", "generative artificial intelligence", "llm", "llms", "large language models"},
    "deep learning": {"deep learning", "dl", "neural networks", "neural network"},
    "neural networks": {"neural networks", "neural network", "deep learning"},
    "chatbots": {"chatbots", "chatbot", "conversational ai", "conversational agents"},
    "image processing": {"image processing", "image analysis", "computer vision", "opencv"},
    "cloud ai": {"cloud ai", "cloud ai services", "aws", "gcp", "azure", "openai api", "gemini"},
    "ai pipelines": {"ai pipelines", "ai pipeline", "ml pipeline", "workflow automation", "n8n"},
    "microservices": {"microservices", "microservice architecture"},
}

COMMON_TECH_TERMS = [
    "Generative AI", "Deep Learning", "Neural Networks", "Machine Learning",
    "Supervised Learning", "Unsupervised Learning", "Classification", "Regression",
    "Natural Language Processing", "NLP", "TF-IDF", "Text Classification",
    "Chatbots", "Conversational AI", "Image Processing", "Computer Vision",
    "Cloud AI", "AI Pipelines", "LLMs", "LangChain", "RAG", "Prompt Engineering",
    "Feature Engineering", "Data Preprocessing", "Cross-Validation", "Model Evaluation",
    "Exploratory Data Analysis", "EDA", "Logistic Regression", "Random Forest",
    "Support Vector Classifier", "SVC", "Multinomial Naive Bayes", "XGBoost",
    "Python", "TypeScript", "JavaScript", "Java", "Go", "Rust", "C++", "SQL",
    "React", "Next.js", "Node.js", "Express.js", "FastAPI", "Django", "Flask",
    "PostgreSQL", "MySQL", "MongoDB", "Redis", "SQLite",
    "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Terraform", "CI/CD",
    "Git", "GitHub", "VS Code", "GitHub Actions", "GraphQL", "REST API", "Microservices",
    "HTML", "CSS", "Tailwind CSS", "PyTorch", "TensorFlow", "Scikit-learn",
    "Pandas", "NumPy", "Matplotlib", "Gemini", "OpenAI", "Ollama", "Streamlit", "n8n",
    "Data Structures & Algorithms", "DBMS", "Operating Systems", "Computer Networks", "OOP",
    "Linux", "Unit Testing", "Pytest", "Jest", "System Design",
]

STRONG_ACTION_VERBS = {
    "architected", "automated", "built", "created", "decreased", "delivered",
    "designed", "developed", "engineered", "enhanced", "established", "executed",
    "implemented", "improved", "increased", "launched", "led", "migrated",
    "optimized", "orchestrated", "reduced", "refactored", "scaled", "shipped",
    "spearheaded", "streamlined",
}


class ExtractedJDKeywords(BaseModel):
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    tools_and_frameworks: list[str] = Field(default_factory=list)
    domain_terms: list[str] = Field(default_factory=list)


def _normalize(term: str) -> str:
    return re.sub(r"\s+", " ", term.strip().lower())


def _canonical_variants(term: str) -> set[str]:
    norm = _normalize(term)
    variants = {norm}
    for canon, aliases in KEYWORD_ALIASES.items():
        if norm == canon or norm in aliases:
            variants.add(canon)
            variants.update(aliases)
    return variants


def _term_in_text(term: str, haystack_lower: str) -> bool:
    for variant in _canonical_variants(term):
        escaped = re.escape(variant)
        if re.search(rf"(?<![a-z0-9]){escaped}(?![a-z0-9])", haystack_lower):
            return True
    return False


def _fallback_extract_jd_keywords(job_description: str) -> ExtractedJDKeywords:
    jd_lower = job_description.lower()
    found_tech = [term for term in COMMON_TECH_TERMS if _term_in_text(term, jd_lower)]
    preferred_markers = ("preferred", "nice to have", "bonus", "optional", "desirable")
    preferred_window = " ".join(
        line.lower()
        for line in job_description.splitlines()
        if any(marker in line.lower() for marker in preferred_markers)
    )
    preferred = [term for term in found_tech if _term_in_text(term, preferred_window)]
    required = [term for term in found_tech if term not in preferred]
    return ExtractedJDKeywords(
        required_skills=required[:16],
        preferred_skills=preferred[:8],
        tools_and_frameworks=[],
        domain_terms=[],
    )


async def extract_jd_keywords(
    job_description: str,
    api_key: str | None = None,
) -> ExtractedJDKeywords:
    jd_hash = hashlib.sha256(job_description.strip().lower().encode("utf-8")).hexdigest()[:16]
    cache_key = f"jd_kw_v2:{jd_hash}"
    cached = await cache_get_json(cache_key)
    if cached:
        return ExtractedJDKeywords.model_validate(cached)

    prompt = f"""Extract the key technical skills, tools, frameworks, and domain keywords from this Job Description.
Rules:
- Keep each keyword concise (1-3 words), exact standard tech name (e.g. "Generative AI", "Python", "FastAPI", "RAG", "LangChain", "Docker", "Regression").
- Put hard requirements in `required_skills`, libraries/tools/frameworks in `tools_and_frameworks`, nice-to-haves in `preferred_skills`, and concepts in `domain_terms`.
- Do NOT include generic filler words like "communication", "team", "experience", "education".

JOB DESCRIPTION:
{job_description[:12000]}
"""
    try:
        result = await generate_structured(
            prompt=prompt,
            response_model=ExtractedJDKeywords,
            system_instruction="You are a deterministic ATS keyword extraction engine.",
            temperature=0.0,
            api_key=api_key,
        )
    except (GeminiConfigurationError, GeminiGenerationError) as exc:
        logger.warning("Gemini keyword extraction unavailable; using local extraction: %s", exc)
        result = _fallback_extract_jd_keywords(job_description)

    await cache_set_json(cache_key, result.model_dump(), ttl_seconds=3600)
    return result


def _resume_to_searchable_text(resume: ResumeSchema) -> str:
    cat_skills = [s for items in resume.skill_categories.values() for s in items]
    parts: list[str] = [
        resume.summary,
        " ".join(resume.skills),
        " ".join(cat_skills),
        " ".join(resume.certifications),
    ]
    for exp in resume.experience:
        parts.extend([exp.title, exp.company, " ".join(exp.bullets)])
    for proj in resume.projects:
        parts.extend([proj.name, " ".join(proj.tech_stack), " ".join(proj.bullets)])
    for edu in resume.education:
        parts.extend([edu.degree, edu.field_of_study, edu.institution])
    for ex in resume.extra_sections:
        parts.extend([ex.title, " ".join(ex.bullets)])
    return "\n".join(parts)


def _score_sections(resume: ResumeSchema) -> tuple[int, list[str]]:
    score = 0
    recs: list[str] = []
    if resume.contact.full_name and (resume.contact.email or resume.contact.phone):
        score += 20
    else:
        recs.append("Add complete contact details (name, email, phone).")

    if len(resume.summary.strip()) >= 40:
        score += 20
    else:
        recs.append("Include a concise 2-3 sentence professional summary tailored to the role.")

    if resume.experience or resume.projects:
        score += 25
    else:
        recs.append("Add work experience or technical projects with concrete deliverables.")

    if len(resume.skills) >= 5:
        score += 20
    else:
        recs.append("List at least 5 relevant technical skills in a dedicated Skills section.")

    if resume.education:
        score += 15
    else:
        recs.append("Include your education background.")

    return min(score, 100), recs


def _score_impact(resume: ResumeSchema) -> tuple[int, list[str]]:
    all_bullets = [b for exp in resume.experience for b in exp.bullets] + [
        b for proj in resume.projects for b in proj.bullets
    ]
    if not all_bullets:
        return 25, ["Add bullet points describing your impact and technical contributions."]

    quantified = sum(1 for b in all_bullets if re.search(r"\d+%|\$\d+|\d+\+?\s*(users|ms|x|requests|hrs|hours|days)", b, re.I) or re.search(r"\b\d+\b", b))
    strong_verbs = sum(1 for b in all_bullets if b.strip().split(" ")[0].lower().rstrip("s.,") in STRONG_ACTION_VERBS)

    quant_ratio = quantified / len(all_bullets)
    verb_ratio = strong_verbs / len(all_bullets)
    score = int(round(min(100, (quant_ratio * 60) + (verb_ratio * 40) + 15)))
    recs: list[str] = []
    if quant_ratio < 0.35:
        recs.append("Quantify more bullet points with metrics (latency, %, scale, users, time saved).")
    if verb_ratio < 0.5:
        recs.append("Start bullets with strong action verbs (Architected, Built, Optimized, Scaled).")
    return score, recs


def _score_formatting(resume: ResumeSchema) -> int:
    score = 70
    if resume.contact.linkedin or resume.contact.github:
        score += 15
    if 3 <= len(resume.skills) <= 40:
        score += 15
    return min(score, 100)


def _parse_resume_date(value: str, end: bool = False) -> date | None:
    text = (value or "").strip()
    if not text:
        return None
    if end and re.search(r"\b(present|current|now)\b", text, re.I):
        today = date.today()
        return date(today.year, today.month, 1)
    match = re.search(r"\b(19|20)\d{2}\b", text)
    if not match:
        return None
    year = int(match.group(0))
    month_match = re.search(r"\b(1[0-2]|0?[1-9])\b", text)
    month = int(month_match.group(1)) if month_match and len(text) > 4 else 1
    return date(year, month, 1)


def _calculate_experience_years(resume: ResumeSchema) -> float:
    intervals: list[tuple[date, date]] = []
    for exp in resume.experience:
        start = _parse_resume_date(exp.start_date)
        end = _parse_resume_date(exp.end_date, end=True)
        if start and end and end >= start:
            intervals.append((start, end))
    if not intervals:
        return 0.0
    intervals.sort()
    merged: list[list[date]] = []
    for start, end in intervals:
        if not merged or start > merged[-1][1]:
            merged.append([start, end])
        elif end > merged[-1][1]:
            merged[-1][1] = end
    months = sum(
        (end.year - start.year) * 12 + (end.month - start.month)
        for start, end in [(item[0], item[1]) for item in merged]
    )
    return round(months / 12.0, 1)


def _extract_experience_match(resume: ResumeSchema, job_description: str) -> ExperienceMatchInfo:
    req_match = re.search(
        r"(?:minimum|min\.?|at\s+least)?\s*(\d+)\+?\s*(?:year|yr)s?(?:\(s\))?\s+(?:of\s+)?experience",
        job_description,
        re.I,
    )
    required_years = int(req_match.group(1)) if req_match else None

    candidate_years = _calculate_experience_years(resume)

    if required_years is None:
        return ExperienceMatchInfo(
            required_years=None,
            candidate_years=candidate_years,
            meets_requirement=True,
            note="No explicit years-of-experience requirement detected in JD.",
        )

    meets = candidate_years >= required_years
    note = (
        f"Meets requirement ({candidate_years:.1f} yrs vs {required_years}+ yrs required)."
        if meets
        else f"Experience gap: JD requires {required_years}+ years of experience, while your resume shows {candidate_years:.0f} years of formal work experience (projects only)."
    )
    return ExperienceMatchInfo(
        required_years=required_years,
        candidate_years=candidate_years,
        meets_requirement=meets,
        note=note,
    )


async def score_resume_against_jd(
    resume: ResumeSchema,
    job_description: str,
    github_repos: Iterable[GitHubRepoMatch] | None = None,
) -> ATSAnalysisSchema:
    """Compute hybrid deterministic + semantic ATS score and classify missing keywords."""
    extracted = await extract_jd_keywords(job_description)
    resume_text_lower = _resume_to_searchable_text(resume).lower()
    repos = list(github_repos or [])

    weighted_terms: list[tuple[str, str, int]] = []
    seen_norm: set[str] = set()

    def _add_terms(items: list[str], category: str, weight: int) -> None:
        for item in items:
            norm = _normalize(item)
            if not norm or norm in seen_norm:
                continue
            seen_norm.add(norm)
            weighted_terms.append((item.strip(), category, weight))

    _add_terms(extracted.required_skills, "required_skill", 3)
    _add_terms(extracted.tools_and_frameworks, "tool_or_framework", 2)
    _add_terms(extracted.preferred_skills, "preferred_skill", 1)
    _add_terms(extracted.domain_terms, "domain_term", 1)

    matched_keywords: list[str] = []
    missing_keywords: list[MissingKeywordItem] = []
    total_weight = sum(w for _, _, w in weighted_terms) or 1
    matched_weight = 0

    for term, category, weight in weighted_terms:
        if _term_in_text(term, resume_text_lower):
            matched_keywords.append(term)
            matched_weight += weight
        else:
            # Check GitHub repos for honest evidence
            gh_evidence_repo = None
            for repo in repos:
                repo_blob = " ".join(
                    [repo.name, repo.description, repo.primary_language, " ".join(repo.detected_stack), repo.readme_excerpt]
                ).lower()
                if _term_in_text(term, repo_blob):
                    gh_evidence_repo = repo.repo_full_name
                    break

            if gh_evidence_repo:
                missing_keywords.append(
                    MissingKeywordItem(
                        keyword=term,
                        category=category,  # type: ignore[arg-type]
                        availability="found_in_github",
                        evidence=f"Detected in GitHub repo: {gh_evidence_repo}",
                    )
                )
            else:
                missing_keywords.append(
                    MissingKeywordItem(
                        keyword=term,
                        category=category,  # type: ignore[arg-type]
                        availability="unverified_gap",
                        evidence="Not found in old resume or synced GitHub repositories.",
                    )
                )

    keyword_score = int(round((matched_weight / total_weight) * 100)) if weighted_terms else 75
    required_terms = list(extracted.required_skills)
    preferred_terms = list(extracted.preferred_skills)

    def _match_percent(terms: list[str]) -> int:
        if not terms:
            return 100
        matched = sum(1 for term in terms if _term_in_text(term, resume_text_lower))
        return int(round((matched / len(terms)) * 100))

    required_match_percent = _match_percent(required_terms)
    preferred_match_percent = _match_percent(preferred_terms)
    project_relevance_score = max((repo.relevance_score for repo in repos), default=0)
    section_score, section_recs = _score_sections(resume)
    impact_score, impact_recs = _score_impact(resume)
    achievement_quality_score = impact_score
    formatting_score = _score_formatting(resume)

    overall = int(
        round(
            keyword_score * 0.50
            + section_score * 0.20
            + impact_score * 0.15
            + formatting_score * 0.15
        )
    )

    exp_match = _extract_experience_match(resume, job_description)
    recommendations = [*section_recs, *impact_recs]
    if not exp_match.meets_requirement:
        # Honest ATS penalty when formal years-of-experience requirement is not met
        overall = max(0, overall - 15)
        recommendations.insert(0, exp_match.note)

    gh_recoverable = [m.keyword for m in missing_keywords if m.availability == "found_in_github"]
    if gh_recoverable:
        recommendations.insert(
            0,
            f"Include matching GitHub projects to honestly cover {len(gh_recoverable)} missing JD keywords: {', '.join(gh_recoverable[:6])}.",
        )

    return ATSAnalysisSchema(
        overall_score=max(0, min(100, overall)),
        breakdown=ATSBreakdown(
            keyword_match_score=keyword_score,
            section_completeness_score=section_score,
            impact_score=impact_score,
            formatting_score=formatting_score,
            required_skill_match_score=required_match_percent,
            preferred_skill_match_score=preferred_match_percent,
            project_relevance_score=project_relevance_score,
            achievement_quality_score=achievement_quality_score,
        ),
        matched_keywords=matched_keywords,
        missing_keywords=missing_keywords,
        recommendations=recommendations[:6],
        experience_match=exp_match,
        required_skill_match_percent=required_match_percent,
        preferred_skill_match_percent=preferred_match_percent,
        project_relevance_score=project_relevance_score,
    )

from app.schemas.resume import GitHubRepoMatch, ResumeSchema


def build_resume_evidence(
    resume: ResumeSchema,
) -> list[dict]:
    records: list[dict] = []
    for skill in resume.skills:
        records.append({
            "category": "verified_from_original",
            "claim_type": "skill",
            "claim_text": skill,
            "source_type": "resume",
            "source_id": "resume_skills",
            "confidence": 1.0,
            "metadata_json": {"section": "skills"},
        })
    for exp in resume.experience:
        records.append({
            "category": "verified_from_original",
            "claim_type": "experience",
            "claim_text": f"{exp.title} at {exp.company}",
            "source_type": "resume",
            "source_id": exp.source_id or exp.company,
            "confidence": 1.0,
            "metadata_json": {"bullets": exp.bullets},
        })
    for project in resume.projects:
        records.append({
            "category": "verified_from_original",
            "claim_type": "project",
            "claim_text": project.name,
            "source_type": "resume",
            "source_id": project.source_id or project.name,
            "confidence": 1.0,
            "metadata_json": {"tech_stack": project.tech_stack, "bullets": project.bullets},
        })
    return records


def build_github_evidence(repos: list[GitHubRepoMatch]) -> list[dict]:
    records: list[dict] = []
    for repo in repos:
        records.append({
            "category": "supported_by_github",
            "claim_type": "project",
            "claim_text": repo.name,
            "source_type": "github",
            "source_id": repo.repo_full_name,
            "confidence": min(1.0, max(0.0, repo.relevance_score / 100)),
            "metadata_json": {
                "url": repo.html_url,
                "stack": repo.detected_stack,
                "matched_keywords": repo.matched_jd_keywords,
            },
        })
    return records

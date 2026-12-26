import asyncio
import uuid
import pytest
from fastapi.testclient import TestClient

from app.core.db import init_db
from app.main import app
from app.schemas.resume import (
    ContactInfo,
    EducationItem,
    ExperienceItem,
    GitHubRepoMatch,
    ProjectItem,
    ResumeSchema,
)
from app.services.ats_scorer import score_resume_against_jd
from app.services.exporter import export_resume_docx, export_resume_pdf
from app.services.github_service import rank_repos_for_jd
from app.services.gemini_client import GeminiGenerationError
from app.services.resume_parser import ResumeParseError, extract_text_from_bytes
from app.services import ats_scorer, resume_parser, tailor_engine
from app.services.tailor_engine import verify_and_enforce_grounding
from app.api.v1 import auth as auth_api


async def _deliver_test_email(email: str, otp: str) -> None:
    return None


auth_api.secrets.randbelow = lambda _limit: 1234
auth_api.send_email_otp = _deliver_test_email


def _register_test_user(client: TestClient, suffix: str = "one") -> dict:
    email = f"test-{suffix}-{uuid.uuid4().hex}@example.com"
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Test Candidate",
        "email": email,
        "password": "SecurePassword123",
    })
    assert response.status_code == 201
    verified = client.post("/api/v1/auth/verify-otp", json={
        "identifier": email,
        "otp": "1234",
        "purpose": "signup",
    })
    assert verified.status_code == 200
    return verified


def _sample_resume() -> ResumeSchema:
    return ResumeSchema(
        contact=ContactInfo(
            full_name="Alex Rivera",
            email="alex@example.com",
            phone="+1-555-0100",
            github="https://github.com/alexrivera",
        ),
        summary="Backend engineer with 3 years of experience building Python and SQL APIs.",
        experience=[
            ExperienceItem(
                source_id="resume_exp_1",
                company="Acme Cloud",
                title="Software Engineer",
                start_date="2022-01",
                end_date="Present",
                bullets=[
                    "Built REST APIs using FastAPI and PostgreSQL serving 50,000 daily users.",
                    "Reduced API p95 latency by 35% using Redis caching.",
                ],
            )
        ],
        projects=[],
        skills=["Python", "FastAPI", "PostgreSQL", "Redis", "Git"],
        education=[
            EducationItem(
                source_id="resume_edu_1",
                institution="State University",
                degree="B.S.",
                field_of_study="Computer Science",
                graduation_date="2021",
            )
        ],
    )


def test_experience_overlap_is_not_double_counted():
    resume = _sample_resume()
    resume.experience = [
        ExperienceItem(company="A", title="Engineer", start_date="Jan 2020", end_date="Dec 2022", bullets=[]),
        ExperienceItem(company="B", title="Consultant", start_date="Jun 2021", end_date="Present", bullets=[]),
    ]
    analysis = asyncio.run(ats_scorer.score_resume_against_jd(
        resume,
        "Engineer role requiring 5 years of experience.",
    ))
    assert analysis.experience_match is not None
    assert 5.5 <= analysis.experience_match.candidate_years <= 7.0


def test_extract_text_validation():
    with pytest.raises(ResumeParseError):
        extract_text_from_bytes("bad.exe", b"binary")
    with pytest.raises(ResumeParseError):
        extract_text_from_bytes("empty.txt", b"   ")
    assert extract_text_from_bytes("ok.txt", b"Alex Rivera\nPython Developer") == "Alex Rivera\nPython Developer"
    with pytest.raises(ResumeParseError):
        extract_text_from_bytes("fake.pdf", b"not-a-real-pdf")
    with pytest.raises(ResumeParseError):
        extract_text_from_bytes("fake.docx", b"not-a-real-docx")


def test_field_confidence_and_ats_methodology():
    resume = _sample_resume()
    parsed = asyncio.run(resume_parser.parse_resume_text(
        "Alex Rivera\nalex@example.com\nSkills: Python, FastAPI"
    ))
    assert parsed.field_confidence
    analysis = asyncio.run(
        ats_scorer.score_resume_against_jd(
            resume,
            "Backend engineer with Python, FastAPI, Docker, and Kubernetes.",
        )
    )
    assert analysis.methodology_version.startswith("ats-explainable")
    assert 0 <= analysis.required_skill_match_percent <= 100
    assert 0 <= analysis.preferred_skill_match_percent <= 100
    assert analysis.breakdown.required_skill_match_score is not None


def test_oauth_callback_rejects_missing_state():
    asyncio.run(init_db())
    with TestClient(app) as client:
        response = client.get("/api/v1/auth/github/callback?code=test")
        assert response.status_code in {400, 422}


@pytest.mark.asyncio
async def test_resume_parser_falls_back_when_gemini_request_fails(monkeypatch):
    async def fail_generation(**_kwargs):
        raise GeminiGenerationError("Gemini request was rejected")

    monkeypatch.setattr(resume_parser, "generate_structured", fail_generation)
    parsed = await resume_parser.parse_resume_text(
        "Alex Rivera\nalex@example.com\nTECHNICAL SKILLS\nPython, FastAPI"
    )

    assert parsed.contact.full_name == "Alex Rivera"
    assert parsed.contact.email == "alex@example.com"
    assert parsed.skills == ["Python", "FastAPI"]


@pytest.mark.asyncio
async def test_ats_keyword_extraction_falls_back_when_gemini_request_fails(monkeypatch):
    async def fail_generation(**_kwargs):
        raise GeminiGenerationError("Gemini request was rejected")

    monkeypatch.setattr(ats_scorer, "generate_structured", fail_generation)
    extracted = await ats_scorer.extract_jd_keywords(
        "A unique local fallback check requiring Python, FastAPI, and Docker."
    )

    assert "Python" in extracted.required_skills
    assert "FastAPI" in extracted.required_skills
    assert "Docker" in extracted.required_skills


@pytest.mark.asyncio
async def test_resume_tailoring_falls_back_when_gemini_request_fails(monkeypatch):
    async def fail_generation(**_kwargs):
        raise GeminiGenerationError("Gemini request was rejected")

    monkeypatch.setattr(tailor_engine, "generate_structured", fail_generation)
    tailored, report = await tailor_engine.generate_tailored_resume(
        old_resume=_sample_resume(),
        job_description="Backend Engineer with Python and FastAPI.",
        selected_repos=[],
        confirmed_skills=[],
        preserve_existing_projects=True,
        jd_keywords=["Python", "FastAPI"],
    )

    assert tailored.contact.full_name == "Alex Rivera"
    assert "Python" in tailored.skills
    assert report.verified


@pytest.mark.asyncio
async def test_ats_scorer_and_github_evidence():
    resume = _sample_resume()
    jd = "Looking for a Backend Engineer with Python, FastAPI, PostgreSQL, Docker, and Kubernetes (k8s) experience."
    gh_repos = [
        GitHubRepoMatch(
            repo_full_name="alexrivera/k8s-deployer",
            name="k8s-deployer",
            html_url="https://github.com/alexrivera/k8s-deployer",
            description="Automated Docker and Kubernetes deployment CLI",
            primary_language="Python",
            detected_stack=["Python", "Docker", "Kubernetes"],
            readme_excerpt="Deploy microservices to Kubernetes clusters with Docker.",
            stars=12,
            relevance_score=90,
        )
    ]

    analysis = await score_resume_against_jd(resume, jd, gh_repos)
    assert 0 <= analysis.overall_score <= 100
    assert "Python" in analysis.matched_keywords
    assert "FastAPI" in analysis.matched_keywords

    missing_map = {m.keyword.lower(): m for m in analysis.missing_keywords}
    assert "docker" in missing_map
    assert missing_map["docker"].availability == "found_in_github"


def test_grounding_verifier_blocks_hallucinations():
    old_resume = _sample_resume()
    selected_repo = GitHubRepoMatch(
        repo_full_name="alexrivera/fastapi-starter",
        name="fastapi-starter",
        html_url="https://github.com/alexrivera/fastapi-starter",
        description="Production FastAPI + Docker template",
        detected_stack=["Python", "FastAPI", "Docker"],
    )

    # Simulate an LLM trying to hallucinate a fake company, fake project, and unverified skill
    hallucinated = ResumeSchema(
        contact=ContactInfo(full_name="Fake Name"),
        summary="Experienced engineer.",
        experience=[
            ExperienceItem(
                source_id="resume_exp_1",
                company="Acme Cloud",
                title="Software Engineer",
                bullets=["Built FastAPI services."],
            ),
            ExperienceItem(
                source_id="fake_exp",
                company="Fake Google Corp",
                title="Principal AI Architect",
                bullets=["Invented quantum computing."],
            ),
        ],
        projects=[
            ProjectItem(
                source_type="github",
                source_id="alexrivera/fastapi-starter",
                name="fastapi-starter",
                url="https://github.com/alexrivera/fastapi-starter",
                tech_stack=["Python", "FastAPI", "Docker"],
                bullets=["Built production FastAPI template with Docker."],
            ),
            ProjectItem(
                source_type="github",
                source_id="fake/repo",
                name="hallucinated-project",
                bullets=["Fake project."],
            ),
        ],
        skills=["Python", "FastAPI", "Docker", "Rust", "Haskell"],
        education=[],
    )

    verified, report = verify_and_enforce_grounding(
        tailored=hallucinated,
        old_resume=old_resume,
        selected_repos=[selected_repo],
        confirmed_skills=["Rust"],
    )

    assert report.verified is False  # violations were caught and stripped
    assert verified.contact.full_name == "Alex Rivera"
    assert len(verified.experience) == 1
    assert verified.experience[0].company == "Acme Cloud"
    assert len(verified.projects) == 1
    assert verified.projects[0].name == "fastapi-starter"
    assert "Rust" in verified.skills
    assert "Docker" in verified.skills
    assert "Haskell" not in verified.skills


def test_rank_repos_and_exports():
    repos = [
        {
            "repo_full_name": "u/blog",
            "name": "blog",
            "html_url": "https://github.com/u/blog",
            "description": "Static HTML blog",
            "primary_language": "HTML",
            "detected_stack": ["HTML", "CSS"],
            "readme_excerpt": "",
            "stars": 1,
        },
        {
            "repo_full_name": "u/ai-ats",
            "name": "ai-ats",
            "html_url": "https://github.com/u/ai-ats",
            "description": "FastAPI and Next.js AI service",
            "primary_language": "Python",
            "detected_stack": ["Python", "FastAPI", "Next.js", "PostgreSQL"],
            "readme_excerpt": "Uses FastAPI, PostgreSQL, and Next.js.",
            "stars": 15,
        },
    ]
    ranked = rank_repos_for_jd(repos, "Need Python FastAPI PostgreSQL engineer", ["Python", "FastAPI", "PostgreSQL"])
    assert ranked[0].name == "ai-ats"

    resume = _sample_resume()
    pdf_bytes = export_resume_pdf(resume)
    docx_bytes = export_resume_docx(resume)
    assert pdf_bytes.startswith(b"%PDF")
    assert len(docx_bytes) > 1000


def test_create_resume_with_sai_structure_and_export():
    asyncio.run(init_db())
    with TestClient(app) as client:
        auth_resp = _register_test_user(client, "sai")
        headers = {"Authorization": f"Bearer {auth_resp.json()['access_token']}"}
        sai_resume = ResumeSchema(
            contact=ContactInfo(
                full_name="Sample Candidate",
                headline="Front-End Developer",
                email="sample@example.com",
                phone="+1-555-0100",
                linkedin="https://linkedin.com/in/sample",
                github="https://github.com/sample",
            ),
            summary="Front-end developer with application experience.",
            experience=[
                ExperienceItem(
                    company="Example Corp",
                    title="Software Engineer",
                    start_date="Jan 2022",
                    end_date="Present",
                    bullets=["Built web applications."],
                )
            ],
            skills=["JavaScript", "React"],
            skill_categories={
                "Languages": ["JavaScript"],
                "Frontend Skills": ["React"],
                "Backend Skills": ["FastAPI"],
                "Industry Knowledge": ["Agile"],
                "Other Skills": ["Git"],
            },
            education=[
                EducationItem(
                    institution="Example University",
                    degree="Bachelor of Technology",
                    field_of_study="Information Technology",
                    graduation_date="May 2022",
                    gpa="7.5/10",
                )
            ],
            projects=[
                ProjectItem(
                    name="Chat Application",
                    bullets=["Built a real-time chat application."],
                )
            ],
            extra_sections=[{"title": "Achievements", "bullets": ["Won a company hackathon."]}],
            section_order=["summary", "extra:Achievements", "experience", "skills", "education", "projects"],
        )
        create_resp = client.post(
            "/api/v1/resumes/create",
            headers=headers,
            json=sai_resume.model_dump(),
        )
        assert create_resp.status_code == 200
        created_resume = create_resp.json()["resume"]
        assert created_resume["section_order"] == [
            "summary",
            "extra:Achievements",
            "experience",
            "skills",
            "education",
            "projects",
        ]
        assert created_resume["structure_mode"] == "sai"
        assert created_resume["experience"][0]["company"] == "Example Corp"
        assert created_resume["extra_sections"][0]["bullets"] == ["Won a company hackathon."]

        created_pdf = client.post(
            "/api/v1/resumes/export?format=pdf",
            headers=headers,
            json=created_resume,
        )
        assert created_pdf.status_code == 200
        assert created_pdf.content.startswith(b"%PDF")

        created_docx = client.post(
            "/api/v1/resumes/export?format=docx",
            headers=headers,
            json=created_resume,
        )
        assert created_docx.status_code == 200
        assert created_docx.content.startswith(b"PK")

        invalid_resume = sai_resume.model_dump()
        invalid_resume["contact"]["full_name"] = ""
        invalid_resp = client.post(
            "/api/v1/resumes/create",
            headers=headers,
            json=invalid_resume,
        )
        assert invalid_resp.status_code == 422


def test_analysis_requires_github_profile():
    asyncio.run(init_db())
    with TestClient(app) as client:
        auth_resp = _register_test_user(client, "github")
        headers = {"Authorization": f"Bearer {auth_resp.json()['access_token']}"}
        upload_resp = client.post(
            "/api/v1/resumes/upload",
            headers=headers,
            data={"title": "Test Resume", "raw_text": "Alex Rivera\nPython, FastAPI"},
        )
        resume_id = upload_resp.json()["resume_id"]
        missing_profile = client.post(
            "/api/v1/jobs/analyze",
            headers=headers,
            json={
                "resume_id": resume_id,
                "target_role": "Backend Engineer",
                "job_description": "Seeking a Backend Engineer skilled in Python and FastAPI.",
                "github_username": "",
            },
        )
        assert missing_profile.status_code == 400
        assert "GitHub profile name" in missing_profile.json()["detail"]


def test_resume_analysis_rejects_a_different_guest_session():
    asyncio.run(init_db())
    with TestClient(app) as client:
        owner = _register_test_user(client, "owner").json()
        other_user = _register_test_user(client, "other").json()
        owner_headers = {"Authorization": f"Bearer {owner['access_token']}"}
        other_headers = {"Authorization": f"Bearer {other_user['access_token']}"}

        upload = client.post(
            "/api/v1/resumes/upload",
            headers=owner_headers,
            data={"title": "Session ownership test", "raw_text": "Backend engineer with Python and FastAPI experience."},
        )
        assert upload.status_code == 200

        mismatched_session = client.post(
            "/api/v1/jobs/analyze",
            headers=other_headers,
            json={
                "resume_id": upload.json()["resume_id"],
                "target_role": "Backend Engineer",
                "job_description": "Build backend services using Python, FastAPI, and PostgreSQL.",
                "github_username": "octocat",
            },
        )
        assert mismatched_session.status_code == 404
        assert mismatched_session.json()["detail"] == "Resume not found."

        owner_session = client.post(
            "/api/v1/jobs/analyze",
            headers=owner_headers,
            json={
                "resume_id": upload.json()["resume_id"],
                "target_role": "Backend Engineer",
                "job_description": "Build backend services using Python, FastAPI, and PostgreSQL.",
                "github_username": "",
            },
        )
        assert owner_session.status_code == 400
        assert "GitHub profile name" in owner_session.json()["detail"]


def test_end_to_end_api_flow(monkeypatch):
    async def valid_github_user(username):
        return {"exists": True, "username": username, "public_repos": 3}

    async def fail_tailor_generation(**_kwargs):
        raise GeminiGenerationError("AI generation disabled for deterministic end-to-end test.")

    monkeypatch.setattr("app.api.v1.jobs.validate_github_user", valid_github_user)
    monkeypatch.setattr(tailor_engine, "generate_structured", fail_tailor_generation)
    asyncio.run(init_db())
    with TestClient(app) as client:
        h = client.get("/health")
        assert h.status_code == 200
        assert h.json()["status"] == "ok"

        auth_resp = _register_test_user(client, "e2e")
        assert auth_resp.status_code == 200
        token = auth_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        upload_resp = client.post(
            "/api/v1/resumes/upload",
            headers=headers,
            data={
                "title": "Backend Resume",
                "raw_text": (
                    "Alex Rivera\nalex@example.com\n"
                    "Skills: Python, FastAPI, PostgreSQL, Redis\n"
                    "- Built REST APIs with FastAPI serving 50,000 users\n"
                    "- Reduced latency by 35% with Redis"
                ),
            },
        )
        assert upload_resp.status_code == 200
        resume_id = upload_resp.json()["resume_id"]

        analyze_resp = client.post(
            "/api/v1/jobs/analyze",
            headers=headers,
            json={
                "resume_id": resume_id,
                "target_role": "Backend Engineer",
                "job_description": "Seeking a Backend Engineer skilled in Python, FastAPI, PostgreSQL, Docker, and Kubernetes.",
                "github_username": "alexrivera",
            },
        )
        assert analyze_resp.status_code == 200
        job_id = analyze_resp.json()["job_id"]

        # Wait briefly for local background task to finish
        import time

        job_data = {}
        for _ in range(25):
            r = client.get(f"/api/v1/jobs/{job_id}", headers=headers)
            assert r.status_code == 200
            job_data = r.json()
            if job_data["status"] in {"analyzed", "failed"}:
                break
            time.sleep(0.1)

        assert job_data["status"] == "analyzed"
        assert job_data["ats_analysis"]["overall_score"] > 0

        profile_resp = client.post(
            "/api/v1/jobs/profiles/analyze",
            headers=headers,
            json={
                "resume_id": resume_id,
                "target_role": "Backend Engineer",
                "job_description": "Seeking a Backend Engineer skilled in Python, FastAPI, PostgreSQL, Docker, and Kubernetes.",
            },
        )
        assert profile_resp.status_code == 200
        assert "required_skills" in profile_resp.json()["profile"]

        evidence_resp = client.get(f"/api/v1/jobs/{job_id}/evidence", headers=headers)
        assert evidence_resp.status_code == 200
        assert "evidence" in evidence_resp.json()

        gaps_resp = client.get(f"/api/v1/career/{job_id}/gaps", headers=headers)
        assert gaps_resp.status_code == 200
        assert "strong_evidence" in gaps_resp.json()

        recommendations_resp = client.get(f"/api/v1/career/{job_id}/recommendations", headers=headers)
        assert recommendations_resp.status_code == 200
        assert "projects" in recommendations_resp.json()
        assert "learning" in recommendations_resp.json()

        interview_resp = client.get(f"/api/v1/career/{job_id}/interview", headers=headers)
        assert interview_resp.status_code == 200
        assert interview_resp.json()["questions"]

        workflow_resp = client.post(
            "/api/v1/agents/workflows",
            headers=headers,
            json={"intent": "Analyze my career gaps", "job_id": job_id},
        )
        assert workflow_resp.status_code == 200
        assert workflow_resp.json()["status"] in {"completed", "waiting_approval"}

        evaluation_resp = client.post(
            f"/api/v1/career/{job_id}/interview/evaluate",
            headers=headers,
            json={
                "answer": "I use FastAPI to build structured REST services, with tests and PostgreSQL-backed persistence.",
                "evidence_sources": ["job_description"],
                "question": "Explain how you would use FastAPI in a production system.",
            },
        )
        assert evaluation_resp.status_code == 200
        assert "feedback" in evaluation_resp.json()
        assert "explanation" in evaluation_resp.json()
        assert "suggested_answer" in evaluation_resp.json()
        assert "missing_details" in evaluation_resp.json()

        chat_resp = client.post(
            f"/api/v1/career/{job_id}/chat",
            headers=headers,
            json={"message": "Which career gaps should I explain in interviews?"},
        )
        assert chat_resp.status_code == 200
        assert "reply" in chat_resp.json()
        assert "grounded_sources" in chat_resp.json()
        assert "sections" in chat_resp.json()
        assert "action_steps" in chat_resp.json()
        assert chat_resp.json()["roadmap"]

        versions_resp = client.get(f"/api/v1/jobs/{job_id}/versions", headers=headers)
        assert versions_resp.status_code == 200
        assert any(v["kind"] == "original" for v in versions_resp.json()["versions"])

        tailor_resp = client.post(
            "/api/v1/jobs/tailor",
            headers=headers,
            json={
                "job_id": job_id,
                "selected_github_repos": [],
                "confirmed_skills": ["Docker"],
                "preserve_existing_projects": True,
            },
        )
        assert tailor_resp.status_code == 200

        for _ in range(25):
            r = client.get(f"/api/v1/jobs/{job_id}", headers=headers)
            job_data = r.json()
            if job_data["status"] in {"completed", "failed"}:
                break
            time.sleep(0.1)

        assert job_data["status"] == "completed"
        assert "Docker" in job_data["tailored_resume"]["skills"]
        versions_resp = client.get(f"/api/v1/jobs/{job_id}/versions", headers=headers)
        assert versions_resp.status_code == 200
        assert any(v["kind"] in {"tailored", "edited"} for v in versions_resp.json()["versions"])

        pdf_dl = client.get(f"/api/v1/jobs/{job_id}/export?format=pdf", headers=headers)
        assert pdf_dl.status_code == 200
        assert pdf_dl.content.startswith(b"%PDF")

        docx_dl = client.get(f"/api/v1/jobs/{job_id}/export?format=docx", headers=headers)
        assert docx_dl.status_code == 200
        assert len(docx_dl.content) > 1000


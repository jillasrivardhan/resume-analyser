from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.db import get_db
from app.models.database import (
    CareerGapAnalysis,
    InterviewSession,
    LearningRecommendation,
    ProjectRecommendation,
    Resume,
    StructuredJobProfile,
    TailorJob,
    User,
)
from app.schemas.resume import GitHubRepoMatch, JobProfileSchema, ResumeSchema
from app.ai_engine.provider_credentials import get_active_provider_key
from app.services.career_intelligence import (
    analyze_career_gaps,
    answer_career_chat,
    evaluate_answer,
    evaluate_answer_with_ai,
    generate_interview_questions,
    generate_personalized_interview_questions,
    recommend_learning,
    recommend_projects,
)
from app.ai_engine.usage import record_usage

router = APIRouter(prefix="/career", tags=["career"])


class InterviewAnswerRequest(BaseModel):
    answer: str = Field(min_length=1, max_length=10000)
    evidence_sources: list[str] = Field(default_factory=list)
    question: str = ""


class CareerChatRequest(BaseModel):
    message: str = Field(min_length=2, max_length=4000)


async def _load_context(
    job_id: str,
    user: User,
    db: AsyncSession,
) -> tuple[TailorJob, ResumeSchema, JobProfileSchema, list[GitHubRepoMatch]]:
    job = await db.get(TailorJob, job_id)
    if not job or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found.")
    resume = await db.get(Resume, job.resume_id)
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    profile_row = await db.scalar(
        select(StructuredJobProfile).where(
            StructuredJobProfile.user_id == user.id,
            StructuredJobProfile.tailor_job_id == job_id,
        )
    )
    if not profile_row:
        raise HTTPException(status_code=404, detail="Structured job profile not found.")
    profile = JobProfileSchema.model_validate(profile_row.profile_json)
    repos = [
        GitHubRepoMatch.model_validate(repo)
        for repo in (job.matched_projects_json or [])
    ]
    return job, ResumeSchema.model_validate(resume.parsed_json), profile, repos


@router.get("/{job_id}/gaps")
async def get_career_gaps(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, resume, profile, repos = await _load_context(job_id, user, db)
    gaps = analyze_career_gaps(resume, profile, repos)
    db.add(
        CareerGapAnalysis(
            user_id=user.id,
            tailor_job_id=job_id,
            gap_json=gaps.model_dump(),
        )
    )
    await db.commit()
    return gaps.model_dump()


@router.get("/{job_id}/recommendations")
async def get_recommendations(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, resume, profile, repos = await _load_context(job_id, user, db)
    gaps = analyze_career_gaps(resume, profile, repos)
    projects = recommend_projects(gaps)
    learning = recommend_learning(gaps)
    db.add(
        ProjectRecommendation(
            user_id=user.id,
            tailor_job_id=job_id,
            recommendation_json={"projects": [item.model_dump() for item in projects]},
        )
    )
    db.add(
        LearningRecommendation(
            user_id=user.id,
            tailor_job_id=job_id,
            recommendation_json={"learning": [item.model_dump() for item in learning]},
        )
    )
    await db.commit()
    return {
        "gaps": gaps.model_dump(),
        "projects": [item.model_dump() for item in projects],
        "learning": [item.model_dump() for item in learning],
    }


@router.get("/{job_id}/interview")
async def get_interview(
    job_id: str,
    personalized: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, resume, profile, _ = await _load_context(job_id, user, db)
    questions = generate_interview_questions(resume, profile)
    if personalized:
        api_key = await get_active_provider_key(db, user.id, "gemini")
        if api_key:
            job = await db.get(TailorJob, job_id)
            questions = await generate_personalized_interview_questions(
                resume=resume,
                profile=profile,
                job_description=job.job_description if job else "",
                api_key=api_key,
            )
            await record_usage(db, user.id, "interview_generation", True)
            await db.commit()
    session_json = {
        "questions": [question.model_dump() for question in questions],
        "answers": [],
        "evaluations": [],
    }
    db.add(
        InterviewSession(
            user_id=user.id,
            tailor_job_id=job_id,
            session_json=session_json,
        )
    )
    await db.commit()
    return session_json


@router.post("/{job_id}/chat")
async def career_chat(
    job_id: str,
    body: CareerChatRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job, resume, profile, repos = await _load_context(job_id, user, db)
    gaps = analyze_career_gaps(resume, profile, repos)
    api_key = await get_active_provider_key(db, user.id, "gemini")
    return (
        await answer_career_chat(
            message=body.message,
            resume=resume,
            profile=profile,
            job_description=job.job_description,
            gaps=gaps,
            api_key=api_key,
        )
    ).model_dump()


@router.post("/{job_id}/interview/evaluate")
async def evaluate_interview_answer(
    job_id: str,
    body: InterviewAnswerRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    job, resume, profile, repos = await _load_context(job_id, user, db)
    api_key = await get_active_provider_key(db, user.id, "gemini")
    evaluation = await evaluate_answer_with_ai(
        answer=body.answer,
        question=body.question or "Answer the interview question with a truthful, evidence-grounded response.",
        resume=resume,
        profile=profile,
        job_description=job.job_description,
        api_key=api_key,
    )
    row = await db.scalar(
        select(InterviewSession)
        .where(
            InterviewSession.user_id == user.id,
            InterviewSession.tailor_job_id == job_id,
        )
        .order_by(InterviewSession.created_at.desc())
        .limit(1)
    )
    if not row:
        row = InterviewSession(
            user_id=user.id,
            tailor_job_id=job_id,
            session_json={"questions": [], "answers": [], "evaluations": []},
        )
        db.add(row)
        await db.flush()
    session_json = dict(row.session_json)
    session_json.setdefault("answers", []).append(body.answer)
    session_json.setdefault("evaluations", []).append(evaluation.model_dump())
    row.session_json = session_json
    await db.commit()
    return evaluation.model_dump()

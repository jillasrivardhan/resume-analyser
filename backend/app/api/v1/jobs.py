import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.db import AsyncSessionLocal, get_db
from app.models.database import Resume, TailorJob, User
from app.schemas.resume import AnalyzeRequest, GitHubRepoMatch, ResumeSchema, TailorRequest
from app.services.ats_scorer import score_resume_against_jd
from app.services.exporter import export_resume_docx, export_resume_pdf
from app.services.github_service import GitHubServiceError, validate_github_user
from app.workers.tasks import enqueue_job

router = APIRouter(prefix="/jobs", tags=["jobs"])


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

    gh_user = body.github_username.strip().lstrip("@")
    if gh_user:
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

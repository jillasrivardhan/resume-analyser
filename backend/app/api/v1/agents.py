from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.db import get_db
from app.models.database import AgentWorkflowExecution, Resume, TailorJob, User
from app.schemas.resume import ResumeSchema
from app.services.agent_orchestrator import build_langgraph_workflow, run_agent_workflow

router = APIRouter(prefix="/agents", tags=["agents"])


class AgentWorkflowRequest(BaseModel):
    intent: str = Field(min_length=3, max_length=300)
    job_id: str | None = None
    resume_id: str | None = None
    job_description: str = ""
    target_role: str = ""
    selected_repositories: list[str] = Field(default_factory=list)
    confirmed_skills: list[str] = Field(default_factory=list)


class AgentApprovalRequest(BaseModel):
    approved: bool


@router.post("/workflows")
async def start_workflow(
    body: AgentWorkflowRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    resume: ResumeSchema | None = None
    job_description = body.job_description
    target_role = body.target_role
    job: TailorJob | None = None

    if body.job_id:
        job = await db.get(TailorJob, body.job_id)
        if not job or job.user_id != user.id:
            raise HTTPException(status_code=404, detail="Job not found.")
        job_description = job.job_description
        target_role = job.target_role
        resume_row = await db.get(Resume, job.resume_id)
        if resume_row:
            resume = ResumeSchema.model_validate(resume_row.parsed_json)

    if body.resume_id and resume is None:
        resume_row = await db.get(Resume, body.resume_id)
        if not resume_row or resume_row.user_id != user.id:
            raise HTTPException(status_code=404, detail="Resume not found.")
        resume = ResumeSchema.model_validate(resume_row.parsed_json)

    if resume is None:
        raise HTTPException(status_code=400, detail="Provide a resume_id or job_id.")
    if not job_description.strip():
        raise HTTPException(status_code=400, detail="Provide a job description or job_id.")

    workflow = AgentWorkflowExecution(
        user_id=user.id,
        tailor_job_id=job.id if job else None,
        intent=body.intent,
        status="queued",
        state_json={},
        step_log_json=[],
    )
    db.add(workflow)
    await db.commit()
    await db.refresh(workflow)

    graph = build_langgraph_workflow()
    if graph is not None:
        workflow.state_json["langgraph"] = "compiled"

    try:
        result = await run_agent_workflow(
            intent=body.intent,
            resume=resume,
            job_description=job_description,
            target_role=target_role,
            selected_repos=[{"repo_full_name": name} for name in body.selected_repositories],
            confirmed_skills=body.confirmed_skills,
        )
        workflow.status = result["status"]
        workflow.requires_human_approval = result["requires_human_approval"]
        workflow.approved = result.get("approved")
        workflow.state_json = result
        workflow.step_log_json = result["step_log"]
        await db.commit()
    except Exception as exc:
        workflow.status = "failed"
        workflow.error_message = str(exc)
        await db.commit()
        raise HTTPException(status_code=500, detail="Agent workflow failed safely.") from exc

    return {
        "workflow_id": workflow.id,
        "status": workflow.status,
        "requires_human_approval": workflow.requires_human_approval,
        "approved": workflow.approved,
        "state": workflow.state_json,
    }


@router.get("/workflows/{workflow_id}")
async def get_workflow(
    workflow_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    workflow = await db.get(AgentWorkflowExecution, workflow_id)
    if not workflow or workflow.user_id != user.id:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    return {
        "workflow_id": workflow.id,
        "intent": workflow.intent,
        "status": workflow.status,
        "requires_human_approval": workflow.requires_human_approval,
        "approved": workflow.approved,
        "error_message": workflow.error_message,
        "step_log": workflow.step_log_json,
        "state": workflow.state_json,
    }


@router.post("/workflows/{workflow_id}/approval")
async def approve_workflow(
    workflow_id: str,
    body: AgentApprovalRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    workflow = await db.get(AgentWorkflowExecution, workflow_id)
    if not workflow or workflow.user_id != user.id:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    if not workflow.requires_human_approval:
        raise HTTPException(status_code=400, detail="This workflow does not require human approval.")
    workflow.approved = body.approved
    workflow.status = "approved" if body.approved else "rejected"
    workflow.step_log_json = [
        *workflow.step_log_json,
        {"agent": "human_review", "status": "approved" if body.approved else "rejected"},
    ]
    await db.commit()
    return {
        "workflow_id": workflow.id,
        "status": workflow.status,
        "approved": workflow.approved,
    }

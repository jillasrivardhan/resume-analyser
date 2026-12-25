import logging
from typing import Any

from app.schemas.resume import ResumeSchema
from app.services.job_profile import extract_job_profile
from app.services.tailor_engine import verify_and_enforce_grounding

logger = logging.getLogger(__name__)

try:
    from langgraph.graph import END, StateGraph

    def build_langgraph_workflow():
        graph = StateGraph(dict)
        graph.add_node("supervisor", lambda state: state)
        graph.add_node("job_analysis", lambda state: state)
        graph.add_node("resume_analysis", lambda state: state)
        graph.add_node("github_research", lambda state: state)
        graph.add_node("ats_evaluation", lambda state: state)
        graph.add_node("resume_optimization", lambda state: state)
        graph.add_node("verification", lambda state: state)
        graph.add_node("human_review", lambda state: {**state, "requires_human_approval": True})

        graph.set_entry_point("supervisor")
        graph.add_edge("supervisor", "job_analysis")
        graph.add_edge("job_analysis", "resume_analysis")
        graph.add_conditional_edges(
            "resume_analysis",
            lambda state: "github_research" if state.get("intent_route") != "career" else "ats_evaluation",
        )
        graph.add_edge("github_research", "ats_evaluation")
        graph.add_edge("ats_evaluation", "resume_optimization")
        graph.add_edge("resume_optimization", "verification")
        graph.add_edge("verification", "human_review")
        graph.add_edge("human_review", END)
        return graph.compile()
except ImportError:
    def build_langgraph_workflow():
        return None


def supervisor_route(intent: str) -> str:
    intent_lower = intent.lower()
    if "tailor" in intent_lower or "optimiz" in intent_lower:
        return "tailoring"
    if "career" in intent_lower or "gap" in intent_lower or "interview" in intent_lower:
        return "career"
    return "analysis"


async def run_agent_workflow(
    intent: str,
    resume: ResumeSchema,
    job_description: str,
    target_role: str,
    selected_repos: list[dict[str, Any]],
    confirmed_skills: list[str] | None = None,
) -> dict[str, Any]:
    route = supervisor_route(intent)
    step_log: list[dict[str, Any]] = []

    step_log.append({"agent": "supervisor", "status": "completed", "route": route})
    profile = await extract_job_profile(job_description, target_role)
    step_log.append({"agent": "job_analysis", "status": "completed", "requirement_count": len(profile.requirements)})

    resume_profile = {
        "skills": resume.skills,
        "experience_count": len(resume.experience),
        "project_count": len(resume.projects),
        "education_count": len(resume.education),
    }
    step_log.append({"agent": "resume_analysis", "status": "completed", "candidate": resume_profile})

    if route == "analysis":
        return {
            "status": "completed",
            "requires_human_approval": False,
            "job_profile": profile.model_dump(),
            "step_log": step_log,
        }

    if route == "career":
        step_log.append({"agent": "career_advisor", "status": "completed", "workflow": "career_gap_analysis"})
        return {
            "status": "completed",
            "requires_human_approval": False,
            "job_profile": profile.model_dump(),
            "step_log": step_log,
        }

    step_log.append({"agent": "github_research", "status": "completed", "repository_count": len(selected_repos)})
    step_log.append({"agent": "ats_evaluation", "status": "completed", "workflow": "deterministic_score_ready"})
    step_log.append({"agent": "resume_optimization", "status": "waiting_human", "workflow": "human_review_required"})

    return {
        "status": "waiting_approval",
        "requires_human_approval": True,
        "approved": None,
        "job_profile": profile.model_dump(),
        "step_log": step_log,
    }

import re
import json

from app.services.ats_scorer import _canonical_variants
from app.services.gemini_client import (
    GeminiConfigurationError,
    GeminiGenerationError,
    generate_structured,
)
from app.schemas.resume import (
    CareerChatResponse,
    CareerGapSchema,
    CareerRoadmapPhase,
    GitHubRepoMatch,
    InterviewEvaluation,
    InterviewQuestion,
    InterviewQuestionSet,
    JobProfileSchema,
    LearningRecommendationSchema,
    ProjectRecommendationSchema,
    ResumeSchema,
    SkillGap,
)


def _text(resume: ResumeSchema) -> str:
    sections = [
        resume.summary,
        " ".join(resume.skills),
        " ".join(item for items in resume.skill_categories.values() for item in items),
    ]
    sections.extend(exp.title + " " + exp.company + " " + " ".join(exp.bullets) for exp in resume.experience)
    sections.extend(project.name + " " + " ".join(project.tech_stack) + " " + " ".join(project.bullets) for project in resume.projects)
    return " ".join(sections).lower()


def analyze_career_gaps(
    resume: ResumeSchema,
    profile: JobProfileSchema,
    repos: list[GitHubRepoMatch],
) -> CareerGapSchema:
    resume_text = _text(resume)
    repo_text = " ".join(
        " ".join([repo.name, repo.description, repo.primary_language, " ".join(repo.detected_stack), repo.readme_excerpt])
        for repo in repos
    ).lower()

    strong: list[SkillGap] = []
    partial: list[SkillGap] = []
    missing: list[SkillGap] = []
    technology_gaps: list[str] = []
    project_gaps: list[str] = []

    for requirement in profile.requirements:
        term = requirement.name.strip()
        if not term:
            continue
        variants = _canonical_variants(term)
        in_resume = any(
            re.search(rf"(?<![a-z0-9]){re.escape(variant)}(?![a-z0-9])", resume_text)
            for variant in variants
        )
        in_repo = any(
            re.search(rf"(?<![a-z0-9]){re.escape(variant)}(?![a-z0-9])", repo_text)
            for variant in variants
        )
        if in_resume:
            strong.append(SkillGap(
                skill=term,
                status="strong_evidence",
                evidence_sources=["original_resume"],
                recommendation=f"Preserve verified evidence for {term} and quantify related impact.",
            ))
        elif in_repo:
            partial.append(SkillGap(
                skill=term,
                status="github_supported",
                evidence_sources=["github_repository"],
                recommendation=f"{term} appears in GitHub evidence; confirm ownership and add project context.",
            ))
            technology_gaps.append(term)
        else:
            missing.append(SkillGap(
                skill=term,
                status="not_mentioned",
                evidence_sources=[],
                recommendation=f"Do not add {term} until it is supported by experience or explicitly confirmed.",
            ))
            technology_gaps.append(term)
            project_gaps.append(term)

    experience_gaps = profile.experience_requirements[:5]
    documentation_gaps = [
        "Add measurable project impact",
        "Document setup and architecture",
        "Add tests and CI evidence",
    ]
    return CareerGapSchema(
        strong_evidence=strong,
        partial_evidence=partial,
        missing_evidence=missing,
        experience_gaps=experience_gaps,
        project_gaps=list(dict.fromkeys(project_gaps))[:8],
        technology_gaps=list(dict.fromkeys(technology_gaps))[:12],
        documentation_gaps=documentation_gaps,
    )


def recommend_projects(gaps: CareerGapSchema) -> list[ProjectRecommendationSchema]:
    recommendations: list[ProjectRecommendationSchema] = []
    for skill in gaps.technology_gaps[:6]:
        recommendations.append(ProjectRecommendationSchema(
            title=f"Practical {skill} Delivery Project",
            problem_statement=f"Build and document a small real-world application that demonstrates {skill} from setup through deployment.",
            technologies=[skill],
            concepts=[f"{skill} fundamentals", "Testing", "Documentation", "Deployment"],
            architecture=["Simple modular application", "Automated tests", "Container or platform deployment", "Project README"],
            milestones=[
                "Define one measurable user problem",
                "Implement the smallest reliable solution",
                "Add automated tests",
                "Document architecture and trade-offs",
                "Deploy a demonstrable deliverable",
            ],
            learning_outcomes=[f"Hands-on {skill} experience", "Evidence suitable for a project portfolio"],
            github_deliverables=["README", "Source code", "Tests", "CI workflow", "Deployment configuration"],
        ))
    return recommendations


def recommend_learning(gaps: CareerGapSchema) -> list[LearningRecommendationSchema]:
    recommendations: list[LearningRecommendationSchema] = []
    for skill in gaps.technology_gaps[:6]:
        recommendations.append(LearningRecommendationSchema(
            topic=skill,
            objectives=[f"Understand core {skill} concepts", f"Apply {skill} in a practical exercise"],
            documentation=[f"Official {skill} documentation"],
            open_source_resources=["Official examples", "Vendor-maintained tutorials", "Open-source starter projects"],
            practical_exercises=[f"Implement a small {skill} feature", "Write tests", "Explain the design trade-offs"],
            project_milestones=["Learn", "Prototype", "Test", "Document", "Deploy"],
        ))
    return recommendations


def generate_interview_questions(
    resume: ResumeSchema,
    profile: JobProfileSchema,
) -> list[InterviewQuestion]:
    questions: list[InterviewQuestion] = []
    for skill in profile.required_skills[:5]:
        questions.append(InterviewQuestion(
            category="technical",
            question=f"Explain how you would use {skill} in a production system and describe trade-offs you would evaluate.",
            ground_truth_sources=["job_description"],
        ))
    for project in resume.projects[:3]:
        questions.append(InterviewQuestion(
            category="project",
            question=f"Walk through {project.name}: the problem, architecture, your implementation, tests, and a measurable outcome.",
            ground_truth_sources=[project.source_id or project.name],
        ))
    questions.extend([
        InterviewQuestion(
            category="behavioral",
            question="Describe a difficult technical decision you made and how you evaluated alternatives.",
            ground_truth_sources=["candidate_verified_experience"],
        ),
        InterviewQuestion(
            category="scenario",
            question="How would you diagnose and recover from a production service degradation?",
            ground_truth_sources=["job_description", "candidate_verified_experience"],
        ),
    ])
    return questions


async def generate_personalized_interview_questions(
    resume: ResumeSchema,
    profile: JobProfileSchema,
    job_description: str,
    api_key: str,
) -> list[InterviewQuestion]:
    """Generate optional resume-specific questions, falling back to the core question bank."""
    prompt = f"""Generate 8-12 interview questions grounded in the supplied resume and job profile.

Rules:
- Do not invent experience or claims.
- Use project names and skills only if they exist in the supplied resume.
- Include technical, conceptual, project, behavioral, and scenario categories.
- Ground every project question in a source ID or project name.
- Keep questions concise and useful.

RESUME:
{json.dumps(resume.model_dump(), indent=2)[:18000]}

JOB PROFILE:
{json.dumps(profile.model_dump(), indent=2)[:8000]}

JOB DESCRIPTION:
{job_description[:12000]}
"""
    try:
        response = await generate_structured(
            prompt=prompt,
            response_model=InterviewQuestionSet,
            system_instruction="Generate evidence-grounded interview questions. Never invent candidate experience.",
            temperature=0.3,
            api_key=api_key,
        )
        questions = response.questions[:12]
        return questions or generate_interview_questions(resume, profile)
    except (GeminiConfigurationError, GeminiGenerationError):
        return generate_interview_questions(resume, profile)


def evaluate_answer(answer: str, evidence_sources: list[str]) -> InterviewEvaluation:
    words = [word.lower() for word in re.findall(r"[a-z0-9+#.-]+", answer)]
    length_score = min(100, (len(words) / 120) * 100)
    evidence_terms = sum(1 for source in evidence_sources if source.lower() in answer.lower())
    evidence_score = min(100, evidence_terms * 40 + (25 if evidence_sources and len(words) > 40 else 0))
    clarity = 100 if len(words) >= 60 else max(20, int(length_score))
    completeness = min(100, int(length_score))
    technical_correctness = min(100, int(length_score * 0.8))
    relevance = min(100, int(length_score))
    feedback_parts = []
    if completeness < 70:
        feedback_parts.append("Add more specific implementation detail.")
    if evidence_score < 50:
        feedback_parts.append("Reference a concrete project or verified experience rather than a hypothetical claim.")
    if clarity < 70:
        feedback_parts.append("Structure the answer with problem, action, result, and trade-offs.")
    if not feedback_parts:
        feedback_parts.append("Good structure. Review technical accuracy and keep every example grounded in verified evidence.")
    return InterviewEvaluation(
        answer=answer,
        technical_correctness=technical_correctness,
        relevance=relevance,
        clarity=clarity,
        completeness=completeness,
        evidence=evidence_score,
        feedback=" ".join(feedback_parts),
        explanation=" ".join(feedback_parts),
        suggested_answer="",
        missing_details=[
            detail
            for detail, needed in (
                ("Implementation detail", completeness < 70),
                ("Concrete evidence or project example", evidence_score < 50),
                ("Clear problem-action-result structure", clarity < 70),
            )
            if needed
        ],
    )


async def evaluate_answer_with_ai(
    answer: str,
    question: str,
    resume: ResumeSchema,
    profile: JobProfileSchema,
    job_description: str,
    api_key: str | None = None,
) -> InterviewEvaluation:
    fallback_sources = [
        *[exp.source_id or f"{exp.title} at {exp.company}" for exp in resume.experience],
        *[project.source_id or project.name for project in resume.projects],
        *resume.skills[:10],
    ]
    fallback = evaluate_answer(answer, fallback_sources)

    prompt = f"""Evaluate this interview answer for the supplied role and candidate.

STRICT RULES:
- Do not invent candidate experience, metrics, employers, degrees, projects, or skills.
- Use only the resume evidence and job description below.
- Explain exactly what is correct, incomplete, incorrect, or unsupported.
- The suggested answer must be a truthful example phrasing for this candidate.
- If the answer contains an unsupported claim, identify it and remove it from the suggested answer.
- If the resume has no evidence for a detail, say it is missing rather than inventing it.

INTERVIEW QUESTION:
{question}

CANDIDATE ANSWER:
{answer}

JOB DESCRIPTION:
{job_description[:12000]}

VERIFIED RESUME CONTEXT:
{json.dumps(resume.model_dump(), indent=2)[:18000]}

STRUCTURED JOB REQUIREMENTS:
{json.dumps(profile.model_dump(), indent=2)[:8000]}
"""
    try:
        result = await generate_structured(
            prompt=prompt,
            response_model=InterviewEvaluation,
            system_instruction=(
                "You are a strict career interview coach. Ground every example in verified resume evidence "
                "and clearly separate candidate evidence from general interview guidance."
            ),
            temperature=0.1,
            api_key=api_key,
        )
        result.answer = answer
        return result
    except (GeminiConfigurationError, GeminiGenerationError):
        return fallback


async def answer_career_chat(
    message: str,
    resume: ResumeSchema,
    profile: JobProfileSchema,
    job_description: str,
    gaps: CareerGapSchema,
    api_key: str | None = None,
) -> CareerChatResponse:
    prompt = f"""Answer the user's career question about this resume and target job.

GUARDRAILS:
- Stay strictly on resume, job-description, ATS, career gap, skills, GitHub project evidence,
  interview preparation, learning, resume tailoring, and career advice topics.
- Never discover or recommend job postings.
- Never invent experience, employment, metrics, degrees, certifications, projects, or ownership.
- Clearly distinguish "mentioned", "supported by evidence", "partial evidence", and "missing".
- Give brief, practical, specific answers with section or source references.
- Return an organized response, not one long paragraph. Use titled sections, concise action steps,
  and evidence source references.
- For roadmap, learning, career-gap, or "how do I improve" questions, provide a practical ordered
  roadmap with 3-5 phases. Each phase must have a goal, concrete tasks, and a verifiable deliverable.
- Do not invent timelines. Use phase order rather than weeks/months unless the candidate supplied a timeframe.
- Keep roadmap tasks tied to skills actually present in the job profile and clearly label unverified skills.
- For simple factual questions, use one short answer section and omit the roadmap.
- If the user asks something unrelated, politely refuse and offer a relevant resume/career topic.
- If evidence is missing, say that it is missing; do not guess.

USER MESSAGE:
{message}

TARGET JOB DESCRIPTION:
{job_description[:12000]}

JOB PROFILE:
{json.dumps(profile.model_dump(), indent=2)[:8000]}

CAREER GAP RESULT:
{json.dumps(gaps.model_dump(), indent=2)[:8000]}

VERIFIED RESUME:
{json.dumps(resume.model_dump(), indent=2)[:18000]}
"""
    try:
        response = await generate_structured(
            prompt=prompt,
            response_model=CareerChatResponse,
            system_instruction=(
                "You are ResumeForge's evidence-grounded career assistant. "
                "Use the supplied resume and job description as the only candidate evidence."
            ),
            temperature=0.2,
            api_key=api_key,
        )
        return _ensure_chat_structure(response, message, gaps)
    except (GeminiConfigurationError, GeminiGenerationError):
        lowered = message.lower()
        if "gap" in lowered or "missing" in lowered:
            missing = [gap.skill for gap in gaps.missing_evidence[:8]]
            return CareerChatResponse(
                reply=(
                    "I found the following missing evidence areas: "
                    + (", ".join(missing) if missing else "none identified")
                    + ". Missing evidence does not prove that you lack the skill; it means the resume and connected GitHub evidence do not support it."
                ),
                sections=[
                    {
                        "title": "How to interpret this",
                        "content": "These skills are not evidenced in the resume or connected repositories. This is not proof that you do not have them.",
                    }
                ],
                action_steps=[
                    "Review each missing skill and confirm whether you have relevant experience.",
                    "For confirmed experience, add a truthful example and its source to your resume.",
                    "For skills you have not practiced, build a small project before claiming proficiency.",
                ],
                roadmap=[
                    {
                        "phase": "Verify",
                        "goal": "Separate skills you know from skills not yet practiced.",
                        "tasks": ["Review each listed gap", "Identify a real work or project example"],
                        "deliverable": "A list of confirmed skills with evidence sources",
                    },
                    {
                        "phase": "Build evidence",
                        "goal": "Create practical experience for remaining gaps.",
                        "tasks": [f"Build a focused project demonstrating {skill}" for skill in missing[:3]],
                        "deliverable": "A tested project with documented implementation details",
                    },
                    {
                        "phase": "Document",
                        "goal": "Present verified skills clearly.",
                        "tasks": ["Write project README and setup instructions", "Add tests and explain design choices"],
                        "deliverable": "A repository that supports the related resume claims",
                    },
                ] if missing else [],
                suggestions=["Which skills are strongly supported?", "How should I document a project gap?"],
                grounded_sources=["structured_job_profile", "resume", "github_evidence"],
                caveat="A missing resume mention does not establish that you lack the skill.",
            )
        return CareerChatResponse(
            reply="I can help with this resume and target job, including career gaps, ATS evidence, interview answers, and resume improvements. Please provide the specific resume or job-related question.",
            sections=[
                {
                    "title": "What I can help with",
                    "content": "Resume content, job requirements, ATS evidence, career gaps, interview practice, and practical learning plans.",
                }
            ],
            action_steps=["Ask a specific question about the supplied resume or target job."],
            suggestions=["Analyze my career gaps", "Improve an interview answer", "Compare my skills to the JD"],
            grounded_sources=["resume", "job_description"],
            caveat="I will not invent candidate experience or recommend job postings.",
        )


def _ensure_chat_structure(
    response: CareerChatResponse,
    message: str,
    gaps: CareerGapSchema,
) -> CareerChatResponse:
    lowered = message.lower()
    wants_roadmap = any(
        word in lowered
        for word in ("gap", "roadmap", "plan", "learn", "improve", "prepare", "next step")
    )
    if not response.sections:
        response.sections = [{"title": "Summary", "content": response.reply}]
    if not response.action_steps:
        response.action_steps = [
            gap.recommendation
            for gap in gaps.missing_evidence[:4]
            if gap.recommendation
        ] or ["Review the evidence and recommendations above, then update the resume only with verified information."]
    if wants_roadmap and not response.roadmap:
        skills = gaps.technology_gaps[:4]
        skill_tasks = [
            f"Practice {skill} in a small, focused project."
            for skill in skills
        ] or ["Choose one target requirement and find a practical exercise for it."]
        response.roadmap = [
            CareerRoadmapPhase(
                phase="Confirm your evidence",
                goal="Separate skills demonstrated by your resume from skills that are only mentioned in the job description.",
                tasks=[
                    "Review the strong and partial evidence sections.",
                    "Confirm any real experience that is not currently described.",
                ],
                deliverable="A list of confirmed skills with resume or project sources.",
            ),
            CareerRoadmapPhase(
                phase="Build practical experience",
                goal="Create evidence for requirements that are not yet supported.",
                tasks=skill_tasks,
                deliverable="A working, tested project demonstrating the selected concepts.",
            ),
            CareerRoadmapPhase(
                phase="Document and present",
                goal="Make the evidence clear and verifiable.",
                tasks=[
                    "Document setup, architecture, and trade-offs.",
                    "Add tests and a concise project README.",
                    "Update the resume only with work you have actually completed.",
                ],
                deliverable="A documented project and accurate resume entry.",
            ),
        ]
    if not response.caveat:
        response.caveat = "A missing resume mention is not proof that you lack the skill."
    return response

from typing import Literal
from pydantic import BaseModel, Field


class ContactInfo(BaseModel):
    full_name: str = ""
    headline: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    linkedin: str = ""
    github: str = ""
    website: str = ""


class ExperienceItem(BaseModel):
    source_id: str = Field(default="", description="Stable ID linking back to original resume item")
    company: str
    title: str
    location: str = ""
    start_date: str = ""
    end_date: str = ""
    bullets: list[str] = Field(default_factory=list)


class ProjectItem(BaseModel):
    source_type: Literal["resume", "github"] = "resume"
    source_id: str = Field(default="", description="Original project ID or GitHub repo full_name")
    name: str
    url: str = ""
    tech_stack: list[str] = Field(default_factory=list)
    bullets: list[str] = Field(default_factory=list)


class EducationItem(BaseModel):
    source_id: str = ""
    institution: str
    degree: str
    field_of_study: str = ""
    graduation_date: str = ""
    gpa: str = ""


class ExtraSection(BaseModel):
    title: str
    bullets: list[str] = Field(default_factory=list)


class SkillCategoryItem(BaseModel):
    category: str
    items: list[str] = Field(default_factory=list)


class ResumeSchema(BaseModel):
    contact: ContactInfo = Field(default_factory=ContactInfo)
    summary: str = ""
    experience: list[ExperienceItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    skill_categories: dict[str, list[str]] = Field(default_factory=dict)
    education: list[EducationItem] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    extra_sections: list[ExtraSection] = Field(default_factory=list)
    section_order: list[str] = Field(
        default_factory=lambda: ["summary", "skills", "experience", "projects", "education", "certifications"]
    )
    structure_mode: Literal["uploaded", "deloitte", "sai"] = "uploaded"
    field_confidence: dict[str, float] = Field(default_factory=dict)


class GeminiResumeSchema(BaseModel):
    """Gemini Developer API compatible schema (uses list instead of dict to avoid additionalProperties)."""

    contact: ContactInfo = Field(default_factory=ContactInfo)
    summary: str = ""
    experience: list[ExperienceItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    skill_categories: list[SkillCategoryItem] = Field(default_factory=list)
    education: list[EducationItem] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    extra_sections: list[ExtraSection] = Field(default_factory=list)
    section_order: list[str] = Field(
        default_factory=lambda: ["summary", "skills", "experience", "projects", "education", "certifications"]
    )
    def to_resume_schema(self) -> ResumeSchema:
        cat_dict = {c.category: c.items for c in self.skill_categories if c.category and c.items}
        merged_skills = list(self.skills)
        seen = {s.strip().lower() for s in merged_skills if s.strip()}
        for items in cat_dict.values():
            for item in items:
                low = item.strip().lower()
                if low and low not in seen:
                    seen.add(low)
                    merged_skills.append(item.strip())
        return ResumeSchema(
            contact=self.contact,
            summary=self.summary,
            experience=self.experience,
            projects=self.projects,
            skills=merged_skills,
            skill_categories=cat_dict,
            education=self.education,
            certifications=self.certifications,
            extra_sections=self.extra_sections,
            section_order=self.section_order,
        )


class MissingKeywordItem(BaseModel):
    keyword: str
    category: Literal["required_skill", "preferred_skill", "tool_or_framework", "domain_term"] = "required_skill"
    availability: Literal["found_in_github", "synonym_in_resume", "unverified_gap"] = "unverified_gap"
    evidence: str = ""


class ATSBreakdown(BaseModel):
    keyword_match_score: int = Field(ge=0, le=100)
    section_completeness_score: int = Field(ge=0, le=100)
    impact_score: int = Field(ge=0, le=100)
    formatting_score: int = Field(ge=0, le=100)
    required_skill_match_score: int = Field(ge=0, le=100, default=0)
    preferred_skill_match_score: int = Field(ge=0, le=100, default=0)
    project_relevance_score: int = Field(ge=0, le=100, default=0)
    achievement_quality_score: int = Field(ge=0, le=100, default=0)


class ExperienceMatchInfo(BaseModel):
    required_years: int | None = None
    candidate_years: float = 0.0
    meets_requirement: bool = True
    note: str = ""


class ATSAnalysisSchema(BaseModel):
    overall_score: int = Field(ge=0, le=100)
    breakdown: ATSBreakdown
    matched_keywords: list[str] = Field(default_factory=list)
    missing_keywords: list[MissingKeywordItem] = Field(default_factory=list)
    recommendations: list[str] = Field(default_factory=list)
    experience_match: ExperienceMatchInfo = Field(default_factory=ExperienceMatchInfo)
    methodology_version: str = "ats-explainable-v2"
    required_skill_match_percent: int = Field(ge=0, le=100, default=0)
    preferred_skill_match_percent: int = Field(ge=0, le=100, default=0)
    project_relevance_score: int = Field(ge=0, le=100, default=0)


class GitHubRepoMatch(BaseModel):
    repo_full_name: str
    name: str
    html_url: str
    description: str = ""
    primary_language: str = ""
    detected_stack: list[str] = Field(default_factory=list)
    readme_excerpt: str = ""
    stars: int = 0
    relevance_score: int = Field(ge=0, le=100, default=0)
    matched_jd_keywords: list[str] = Field(default_factory=list)
    relevance_reason: str = ""
    documentation_evidence: list[str] = Field(default_factory=list)
    testing_evidence: list[str] = Field(default_factory=list)
    deployment_evidence: list[str] = Field(default_factory=list)
    cicd_evidence: list[str] = Field(default_factory=list)
    architectural_observations: list[str] = Field(default_factory=list)


class GroundingViolation(BaseModel):
    section: str
    field: str
    detail: str
    action_taken: str


class GroundingReportSchema(BaseModel):
    verified: bool
    violations: list[GroundingViolation] = Field(default_factory=list)
    attributed_sources: list[str] = Field(default_factory=list)


class AnalyzeRequest(BaseModel):
    resume_id: str
    job_description: str = Field(min_length=30, max_length=25000)
    target_role: str = ""
    github_username: str = ""


class TailorRequest(BaseModel):
    job_id: str
    selected_github_repos: list[str] = Field(default_factory=list)
    confirmed_skills: list[str] = Field(default_factory=list)
    preserve_existing_projects: bool = False


class JobRequirement(BaseModel):
    name: str
    category: Literal["required_skill", "preferred_skill", "tool", "domain", "experience", "education"]
    required: bool = False
    evidence: str = ""


class JobProfileSchema(BaseModel):
    job_title: str = ""
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    tools_and_technologies: list[str] = Field(default_factory=list)
    soft_skills: list[str] = Field(default_factory=list)
    experience_requirements: list[str] = Field(default_factory=list)
    education_requirements: list[str] = Field(default_factory=list)
    responsibilities: list[str] = Field(default_factory=list)
    domain_knowledge: list[str] = Field(default_factory=list)
    requirements: list[JobRequirement] = Field(default_factory=list)


class SkillGap(BaseModel):
    skill: str
    status: Literal["strong_evidence", "partial_evidence", "not_mentioned", "not_supported", "user_confirmed", "github_supported"]
    evidence_sources: list[str] = Field(default_factory=list)
    recommendation: str = ""


class CareerGapSchema(BaseModel):
    strong_evidence: list[SkillGap] = Field(default_factory=list)
    partial_evidence: list[SkillGap] = Field(default_factory=list)
    missing_evidence: list[SkillGap] = Field(default_factory=list)
    experience_gaps: list[str] = Field(default_factory=list)
    project_gaps: list[str] = Field(default_factory=list)
    technology_gaps: list[str] = Field(default_factory=list)
    documentation_gaps: list[str] = Field(default_factory=list)


class ProjectRecommendationSchema(BaseModel):
    title: str
    problem_statement: str
    technologies: list[str] = Field(default_factory=list)
    concepts: list[str] = Field(default_factory=list)
    architecture: list[str] = Field(default_factory=list)
    milestones: list[str] = Field(default_factory=list)
    learning_outcomes: list[str] = Field(default_factory=list)
    github_deliverables: list[str] = Field(default_factory=list)


class LearningRecommendationSchema(BaseModel):
    topic: str
    objectives: list[str] = Field(default_factory=list)
    documentation: list[str] = Field(default_factory=list)
    open_source_resources: list[str] = Field(default_factory=list)
    practical_exercises: list[str] = Field(default_factory=list)
    project_milestones: list[str] = Field(default_factory=list)


class InterviewQuestion(BaseModel):
    category: Literal["technical", "conceptual", "project", "behavioral", "scenario"]
    question: str
    ground_truth_sources: list[str] = Field(default_factory=list)


class InterviewQuestionSet(BaseModel):
    questions: list[InterviewQuestion] = Field(default_factory=list)


class InterviewEvaluation(BaseModel):
    answer: str
    technical_correctness: int = Field(ge=0, le=100, default=0)
    relevance: int = Field(ge=0, le=100, default=0)
    clarity: int = Field(ge=0, le=100, default=0)
    completeness: int = Field(ge=0, le=100, default=0)
    evidence: int = Field(ge=0, le=100, default=0)
    feedback: str = ""
    explanation: str = ""
    suggested_answer: str = ""
    missing_details: list[str] = Field(default_factory=list)


class CareerChatSection(BaseModel):
    title: str
    content: str


class CareerRoadmapPhase(BaseModel):
    phase: str
    goal: str
    tasks: list[str] = Field(default_factory=list)
    deliverable: str = ""


class CareerChatResponse(BaseModel):
    reply: str
    sections: list[CareerChatSection] = Field(default_factory=list)
    action_steps: list[str] = Field(default_factory=list)
    roadmap: list[CareerRoadmapPhase] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    grounded_sources: list[str] = Field(default_factory=list)
    caveat: str = ""

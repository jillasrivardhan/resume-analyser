export interface ContactInfo {
  full_name: string;
  headline?: string;
  email: string;
  phone: string;
  location: string;
  linkedin: string;
  github: string;
  website: string;
}

export interface ExperienceItem {
  source_id: string;
  company: string;
  title: string;
  location: string;
  start_date: string;
  end_date: string;
  bullets: string[];
}

export interface ProjectItem {
  source_type: "resume" | "github";
  source_id: string;
  name: string;
  url: string;
  tech_stack: string[];
  bullets: string[];
}

export interface EducationItem {
  source_id: string;
  institution: string;
  degree: string;
  field_of_study: string;
  graduation_date: string;
  gpa: string;
}

export interface ResumeSchema {
  contact: ContactInfo;
  summary: string;
  experience: ExperienceItem[];
  projects: ProjectItem[];
  skills: string[];
  skill_categories?: Record<string, string[]>;
  education: EducationItem[];
  certifications: string[];
  extra_sections?: Array<{ title: string; bullets: string[] }>;
  section_order?: string[];
  structure_mode?: "uploaded" | "deloitte" | "sai";
  field_confidence?: Record<string, number>;
}

export interface MissingKeywordItem {
  keyword: string;
  category: string;
  availability: "found_in_github" | "synonym_in_resume" | "unverified_gap";
  evidence: string;
}

export interface ATSAnalysis {
  overall_score: number;
  breakdown: {
    keyword_match_score: number;
    section_completeness_score: number;
    impact_score: number;
    formatting_score: number;
    required_skill_match_score?: number;
    preferred_skill_match_score?: number;
    project_relevance_score?: number;
    achievement_quality_score?: number;
  };
  methodology_version?: string;
  required_skill_match_percent?: number;
  preferred_skill_match_percent?: number;
  project_relevance_score?: number;
  matched_keywords: string[];
  missing_keywords: MissingKeywordItem[];
  recommendations: string[];
  experience_match?: {
    required_years: number | null;
    candidate_years: number;
    meets_requirement: boolean;
    note: string;
  };
}

export interface GitHubRepoMatch {
  repo_full_name: string;
  name: string;
  html_url: string;
  description: string;
  primary_language: string;
  detected_stack: string[];
  readme_excerpt: string;
  stars: number;
  relevance_score: number;
  matched_jd_keywords: string[];
  relevance_reason: string;
  documentation_evidence?: string[];
  testing_evidence?: string[];
  deployment_evidence?: string[];
  cicd_evidence?: string[];
  architectural_observations?: string[];
}

export interface GroundingReport {
  verified: boolean;
  violations: Array<{
    section: string;
    field: string;
    detail: string;
    action_taken: string;
  }>;
  attributed_sources: string[];
}

export interface JobStatusResponse {
  job_id: string;
  status: "queued" | "processing" | "analyzed" | "tailoring" | "completed" | "failed";
  progress_message: string;
  error_message: string | null;
  ats_analysis: ATSAnalysis | null;
  matched_projects: GitHubRepoMatch[] | null;
  tailored_resume: ResumeSchema | null;
  after_ats_analysis: ATSAnalysis | null;
  grounding_report: GroundingReport | null;
}

export interface JobHistoryItem {
  job_id: string;
  target_role: string;
  candidate_name: string;
  status: string;
  before_score: number | null;
  after_score: number | null;
  created_at: string;
}

export interface EvidenceItem {
  evidence_id: string;
  category: string;
  claim_type: string;
  claim_text: string;
  source_type: string;
  source_id: string;
  confidence: number;
  metadata: Record<string, unknown>;
}

export interface EvidenceGraphResponse {
  job_profile: unknown | null;
  evidence: EvidenceItem[];
}

export interface ResumeVersionItem {
  version_id: string;
  name: string;
  kind: string;
  ats_score: number | null;
  created_at: string;
}

export interface SkillGap {
  skill: string;
  status: string;
  evidence_sources: string[];
  recommendation: string;
}

export interface CareerGapResponse {
  strong_evidence: SkillGap[];
  partial_evidence: SkillGap[];
  missing_evidence: SkillGap[];
  experience_gaps: string[];
  project_gaps: string[];
  technology_gaps: string[];
  documentation_gaps: string[];
}

export interface ProjectRecommendation {
  title: string;
  problem_statement: string;
  technologies: string[];
  concepts: string[];
  architecture: string[];
  milestones: string[];
  learning_outcomes: string[];
  github_deliverables: string[];
}

export interface LearningRecommendation {
  topic: string;
  objectives: string[];
  documentation: string[];
  open_source_resources: string[];
  practical_exercises: string[];
  project_milestones: string[];
}

export interface CareerRecommendationsResponse {
  gaps: CareerGapResponse;
  projects: ProjectRecommendation[];
  learning: LearningRecommendation[];
}

export interface InterviewQuestion {
  category: "technical" | "conceptual" | "project" | "behavioral" | "scenario";
  question: string;
  ground_truth_sources: string[];
}

export interface InterviewEvaluationResult {
  answer: string;
  technical_correctness: number;
  relevance: number;
  clarity: number;
  completeness: number;
  evidence: number;
  feedback: string;
  explanation: string;
  suggested_answer: string;
  missing_details: string[];
}

export interface CareerChatResponse {
  reply: string;
  sections: Array<{ title: string; content: string }>;
  action_steps: string[];
  roadmap: Array<{
    phase: string;
    goal: string;
    tasks: string[];
    deliverable: string;
  }>;
  suggestions: string[];
  grounded_sources: string[];
  caveat: string;
}

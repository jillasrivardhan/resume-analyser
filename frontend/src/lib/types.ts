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
  };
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

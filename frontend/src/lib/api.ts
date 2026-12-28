import {
  EvidenceGraphResponse,
  CareerGapResponse,
  CareerRecommendationsResponse,
  InterviewQuestion,
  InterviewEvaluationResult,
  CareerChatResponse,
  JobHistoryItem,
  JobStatusResponse,
  ResumeSchema,
  ResumeVersionItem,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
let sessionToken: string | null = null;
let sessionInitialization: Promise<string> | null = null;
let guestSessionInitialization: Promise<string> | null = null;

function getToken(): string | null {
  return sessionToken;
}

export function setToken(token: string) {
  sessionToken = token;
}

export function clearToken() {
  sessionToken = null;
}

export type AuthUser = {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  location: string;
  age: number | null;
  education_level: string;
  is_verified: boolean;
  is_guest: boolean;
  github_connected: boolean;
  github_username: string | null;
};

function getCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((cookie) => cookie.startsWith("rf_csrf="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

function withCsrf(headers: HeadersInit = {}): HeadersInit {
  const csrf = getCsrfToken();
  return csrf ? { ...headers, "X-CSRF-Token": csrf } : headers;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const res = await fetch(`${API_BASE}/api/v1/auth/me`, {
    credentials: "include",
  });
  if (!res.ok) return null;
  return res.json();
}

export type AuthChallengeOrSession =
  | { status: "otp_required"; identifier_mask: string; purpose: "signup" | "login" }
  | { user: AuthUser; access_token: string };

export async function registerAccount(params: {
  full_name: string;
  email?: string;
  phone?: string;
  location?: string;
  age?: number;
  education_level?: string;
  password: string;
}): Promise<AuthChallengeOrSession> {
  const res = await fetch(`${API_BASE}/api/v1/auth/register`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({ detail: "Registration failed" }));
  if (!res.ok) throw new Error(data.detail || "Registration failed");
  if (data.access_token) setToken(data.access_token);
  return data;
}

export async function loginAccount(params: {
  email?: string;
  phone?: string;
  password: string;
  remember_device?: boolean;
}): Promise<AuthChallengeOrSession> {
  const res = await fetch(`${API_BASE}/api/v1/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({ detail: "Invalid email or password" }));
  if (!res.ok) throw new Error(data.detail || "Invalid email or password");
  if (data.access_token) setToken(data.access_token);
  return data;
}

export async function verifyAccountOtp(params: {
  identifier: string;
  otp: string;
  purpose: "signup" | "login";
}): Promise<AuthUser> {
  const res = await fetch(`${API_BASE}/api/v1/auth/verify-otp`, {
    method: "POST",
    credentials: "include",
    headers: withCsrf({ "Content-Type": "application/json" }),
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({ detail: "Verification failed" }));
  if (!res.ok) throw new Error(data.detail || "Verification failed");
  setToken(data.access_token || "");
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await fetch(`${API_BASE}/api/v1/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: withCsrf(),
  });
  clearToken();
}

export async function refreshSession(): Promise<AuthUser | null> {
  const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: withCsrf(),
  });
  if (!res.ok) {
    clearToken();
    return null;
  }
  const data = await res.json();
  setToken(data.access_token || "");
  return data.user || null;
}

export async function createGuestSession(): Promise<string> {
  if (guestSessionInitialization) return guestSessionInitialization;

  const initialization = (async () => {
    const res = await fetch(`${API_BASE}/api/v1/auth/guest`, {
      method: "POST",
      credentials: "include",
    });
    if (!res.ok) throw new Error("Failed to initialize session");
    const data = await res.json();
    setToken(data.access_token);
    return data.access_token;
  })();
  guestSessionInitialization = initialization;

  try {
    return await initialization;
  } finally {
    if (guestSessionInitialization === initialization) {
      guestSessionInitialization = null;
    }
  }
}

export function ensureSession(): Promise<string> {
  const existingToken = getToken();
  if (existingToken) return Promise.resolve(existingToken);
  if (sessionInitialization) return sessionInitialization;

  const initialization = (async () => {
    try {
      const cookieProbe = await fetch(`${API_BASE}/api/v1/auth/me`, {
        credentials: "include",
      });
      if (cookieProbe.ok) return getToken() || "";
    } catch {
      return "";
    }
    return "";
  })();
  sessionInitialization = initialization;

  return initialization.finally(() => {
    if (sessionInitialization === initialization) {
      sessionInitialization = null;
    }
  });
}

/** Authenticated fetch that automatically refreshes an expired/invalid JWT session token and retries once. */
async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let token = await ensureSession();
  const buildHeaders = (t: string): HeadersInit =>
    t
      ? withCsrf({
          ...(init.headers || {}),
          Authorization: `Bearer ${t}`,
        })
      : withCsrf(init.headers || {});

  let res = await fetch(url, {
    ...init,
    credentials: "include",
    headers: buildHeaders(token),
  });
  if (res.status === 401 && (token || getCsrfToken())) {
    const refreshedUser = await refreshSession();
    if (refreshedUser) {
      token = getToken() || "";
      res = await fetch(url, {
        ...init,
        credentials: "include",
        headers: buildHeaders(token),
      });
    }
  }
  return res;
}

export async function getGitHubOAuthUrl(): Promise<string | null> {
  const res = await fetch(`${API_BASE}/api/v1/auth/github/login`, {
    credentials: "include",
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.authorize_url || null;
}

export async function validateGitHubUsername(username: string): Promise<{ exists: boolean; username: string; public_repos: number | null }> {
  const res = await fetch(`${API_BASE}/api/v1/github/validate?username=${encodeURIComponent(username.trim())}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `GitHub profile '${username}' was not found.` }));
    throw new Error(err.detail || `GitHub profile '${username}' was not found.`);
  }
  return res.json();
}

export async function uploadResume(file: File | null, rawText: string): Promise<{ resume_id: string; parsed: ResumeSchema }> {
  const form = new FormData();
  if (file) {
    form.append("file", file);
  } else {
    form.append("raw_text", rawText);
  }
  const res = await authFetch(`${API_BASE}/api/v1/resumes/upload`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Upload failed" }));
    throw new Error(err.detail || "Failed to upload resume");
  }
  return res.json();
}

export async function updateParsedResume(resumeId: string, parsed: ResumeSchema): Promise<ResumeSchema> {
  const res = await authFetch(`${API_BASE}/api/v1/resumes/${resumeId}/parsed`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(parsed),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to save parsed resume" }));
    throw new Error(err.detail || "Failed to save parsed resume");
  }
  const data = await res.json();
  return data.parsed;
}

export async function createResume(resume: ResumeSchema): Promise<ResumeSchema> {
  const res = await authFetch(`${API_BASE}/api/v1/resumes/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(resume),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Resume creation failed" }));
    throw new Error(err.detail || "Failed to create resume");
  }
  const data = await res.json();
  return data.resume;
}

export async function downloadCreatedResume(resume: ResumeSchema, format: "pdf" | "docx") {
  const res = await authFetch(`${API_BASE}/api/v1/resumes/export?format=${format}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(resume),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: `Failed to export ${format.toUpperCase()}` }));
    throw new Error(err.detail || `Failed to export ${format.toUpperCase()}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${resume.contact.full_name.trim().replace(/\s+/g, "_") || "new_resume"}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function startAnalysis(params: {
  resume_id: string;
  job_description: string;
  target_role: string;
  github_username: string;
}): Promise<{ job_id: string }> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Analysis failed" }));
    throw new Error(err.detail || "Failed to start analysis");
  }
  return res.json();
}

export async function startTailor(params: {
  job_id: string;
  selected_github_repos: string[];
  confirmed_skills: string[];
  preserve_existing_projects: boolean;
}): Promise<{ job_id: string }> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/tailor`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Tailoring failed" }));
    throw new Error(err.detail || "Failed to start tailoring");
  }
  return res.json();
}

export async function listJobs(): Promise<JobHistoryItem[]> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs`);
  if (!res.ok) return [];
  const data = await res.json();
  return data.jobs || [];
}

export async function getJobStatus(jobId: string): Promise<JobStatusResponse> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}`);
  if (!res.ok) throw new Error("Failed to fetch job status");
  return res.json();
}

export async function getJobEvidence(jobId: string): Promise<EvidenceGraphResponse> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}/evidence`);
  if (!res.ok) throw new Error("Failed to fetch evidence graph");
  return res.json();
}

export async function listResumeVersions(jobId: string): Promise<{ versions: ResumeVersionItem[] }> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}/versions`);
  if (!res.ok) throw new Error("Failed to fetch resume versions");
  return res.json();
}

export async function restoreResumeVersion(jobId: string, versionId: string) {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}/versions/${versionId}/restore`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to restore resume version");
  return res.json();
}

export async function getCareerGaps(jobId: string): Promise<CareerGapResponse> {
  const res = await authFetch(`${API_BASE}/api/v1/career/${jobId}/gaps`);
  if (!res.ok) throw new Error("Failed to fetch career gaps");
  return res.json();
}

export async function getCareerRecommendations(jobId: string): Promise<CareerRecommendationsResponse> {
  const res = await authFetch(`${API_BASE}/api/v1/career/${jobId}/recommendations`);
  if (!res.ok) throw new Error("Failed to fetch career recommendations");
  return res.json();
}

export async function getInterview(jobId: string, personalized = false): Promise<{ questions: InterviewQuestion[] }> {
  const res = await authFetch(`${API_BASE}/api/v1/career/${jobId}/interview?personalized=${personalized}`);
  if (!res.ok) throw new Error("Failed to prepare interview questions");
  return res.json();
}

export async function evaluateInterviewAnswer(
  jobId: string,
  answer: string,
  evidenceSources: string[],
  question: string = "",
): Promise<InterviewEvaluationResult> {
  const res = await authFetch(`${API_BASE}/api/v1/career/${jobId}/interview/evaluate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer, evidence_sources: evidenceSources, question }),
  });
  if (!res.ok) throw new Error("Failed to evaluate interview answer");
  return res.json();
}

export async function sendCareerChat(jobId: string, message: string): Promise<CareerChatResponse> {
  const res = await authFetch(`${API_BASE}/api/v1/career/${jobId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to send career assistant message" }));
    throw new Error(err.detail || "Failed to send career assistant message");
  }
  return res.json();
}

export async function startAgentWorkflow(params: {
  intent: string;
  job_id?: string;
  resume_id?: string;
  job_description?: string;
  target_role?: string;
}) {
  const res = await authFetch(`${API_BASE}/api/v1/agents/workflows`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) throw new Error("Failed to start agent workflow");
  return res.json();
}

export async function approveAgentWorkflow(workflowId: string, approved: boolean) {
  const res = await authFetch(`${API_BASE}/api/v1/agents/workflows/${workflowId}/approval`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approved }),
  });
  if (!res.ok) throw new Error("Failed to submit workflow approval");
  return res.json();
}

export async function saveTailoredResume(jobId: string, updated: ResumeSchema) {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}/tailored`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updated),
  });
  if (!res.ok) throw new Error("Failed to save resume changes");
  return res.json();
}

export async function deleteJob(jobId: string): Promise<void> {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete session");
}

export type AIProviderStatus = {
  provider: string;
  connected: boolean;
  active: boolean;
  last_validation_at: string | null;
  key_hint: string | null;
};

export type AIUsageSummary = {
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  by_feature: Record<string, { success: number; failure: number }>;
};

export async function getAIUsage(): Promise<AIUsageSummary> {
  const res = await authFetch(`${API_BASE}/api/v1/ai-providers/usage`);
  if (!res.ok) throw new Error("Failed to load AI usage");
  return res.json();
}

export async function getAIProviderStatus(provider = "gemini"): Promise<AIProviderStatus> {
  const res = await authFetch(`${API_BASE}/api/v1/ai-providers/status?provider=${encodeURIComponent(provider)}`);
  if (!res.ok) throw new Error("Failed to load AI provider status");
  return res.json();
}

export async function connectAIProvider(provider: string, apiKey: string): Promise<AIProviderStatus> {
  const res = await authFetch(`${API_BASE}/api/v1/ai-providers/connect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, api_key: apiKey }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Failed to connect provider" }));
    throw new Error(err.detail || "Failed to connect provider");
  }
  return res.json();
}

export async function testAIProvider(provider = "gemini"): Promise<{ connected: boolean; active: boolean }> {
  const res = await authFetch(`${API_BASE}/api/v1/ai-providers/${encodeURIComponent(provider)}/test`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: "Provider validation failed" }));
    throw new Error(err.detail || "Provider validation failed");
  }
  return res.json();
}

export async function disconnectAIProvider(provider = "gemini"): Promise<void> {
  const res = await authFetch(`${API_BASE}/api/v1/ai-providers/${encodeURIComponent(provider)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to disconnect provider");
}

export async function downloadExport(jobId: string, format: "pdf" | "docx") {
  const res = await authFetch(`${API_BASE}/api/v1/jobs/${jobId}/export?format=${format}`);
  if (!res.ok) throw new Error(`Failed to export ${format.toUpperCase()}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tailored_resume_ATS.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

import { JobHistoryItem, JobStatusResponse, ResumeSchema } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("rf_token");
}

export function setToken(token: string) {
  if (typeof window !== "undefined") {
    localStorage.setItem("rf_token", token);
  }
}

export function clearToken() {
  if (typeof window !== "undefined") {
    localStorage.removeItem("rf_token");
  }
}

export async function createGuestSession(): Promise<string> {
  const res = await fetch(`${API_BASE}/api/v1/auth/guest`, { method: "POST" });
  if (!res.ok) throw new Error("Failed to initialize session");
  const data = await res.json();
  setToken(data.access_token);
  return data.access_token;
}

export async function ensureSession(): Promise<string> {
  const existing = getToken();
  if (existing) return existing;
  return createGuestSession();
}

/** Authenticated fetch that automatically refreshes an expired/invalid JWT session token and retries once. */
async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let token = await ensureSession();
  const buildHeaders = (t: string): HeadersInit => ({
    ...(init.headers || {}),
    Authorization: `Bearer ${t}`,
  });

  let res = await fetch(url, { ...init, headers: buildHeaders(token) });
  if (res.status === 401) {
    clearToken();
    token = await createGuestSession();
    res = await fetch(url, { ...init, headers: buildHeaders(token) });
  }
  return res;
}

export async function getGitHubOAuthUrl(): Promise<string | null> {
  const res = await fetch(`${API_BASE}/api/v1/auth/github/login`);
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

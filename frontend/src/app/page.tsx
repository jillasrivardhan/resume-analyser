"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  Github,
  History,
  ImageIcon,
  Loader2,
  Menu,
  Moon,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  createResume,
  deleteJob,
  downloadCreatedResume,
  downloadExport,
  ensureSession,
  getGitHubOAuthUrl,
  getJobStatus,
  getJobEvidence,
  getCareerGaps,
  getCareerRecommendations,
  getInterview,
  evaluateInterviewAnswer,
  sendCareerChat,
  startAgentWorkflow,
  approveAgentWorkflow,
  AuthUser,
  getCurrentUser,
  loginAccount,
  logoutAccount,
  registerAccount,
  verifyAccountOtp,
  listJobs,
  listResumeVersions,
  restoreResumeVersion,
  saveTailoredResume,
  setToken,
  startAnalysis,
  startTailor,
  uploadResume,
  validateGitHubUsername,
} from "@/lib/api";
import {
  ATSAnalysis,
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
} from "@/lib/types";

function ATSScorePanel({
  title,
  analysis,
  compareScore,
  cardBg,
  textMuted,
  onAddConfirmedKeyword,
}: {
  title: string;
  analysis: ATSAnalysis;
  compareScore?: number | null;
  cardBg: string;
  textMuted: string;
  onAddConfirmedKeyword?: (keyword: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 md:grid-cols-3">
        <div className={`p-6 ${cardBg}`}>
          <p className={`text-sm font-bold uppercase tracking-wider ${textMuted}`}>{title}</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-5xl font-extrabold text-violet-500">{analysis.overall_score}</span>
            <span className={`text-base ${textMuted}`}>/ 100</span>
            {compareScore !== null && compareScore !== undefined && (
              <span className="ml-2 rounded-full bg-emerald-500/20 px-3 py-1 text-sm font-bold text-emerald-500">
                {analysis.overall_score >= compareScore ? `+${analysis.overall_score - compareScore}` : analysis.overall_score - compareScore} vs old
              </span>
            )}
          </div>

          <div className="mt-5 space-y-3 text-sm">
            {Object.entries(analysis.breakdown).map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between">
                  <span className="capitalize">{k.replace(/_/g, " ")}</span>
                  <span className="font-bold">{v}%</span>
                </div>
                <div className="mt-1 h-2.5 w-full rounded-full bg-slate-500/20">
                  <div className="h-2.5 rounded-full bg-violet-500" style={{ width: `${v}%` }} />
                </div>
              </div>
            ))}
          </div>

          {analysis.experience_match && !analysis.experience_match.meets_requirement && (
            <div className="mt-4 rounded-xl border border-amber-400 bg-amber-500/15 p-3 text-sm text-amber-600 dark:text-amber-300">
              <strong>Experience Mismatch:</strong> {analysis.experience_match.note}
            </div>
          )}
        </div>

        <div className={`p-6 md:col-span-2 ${cardBg}`}>
          <h3 className="mb-4 text-lg font-bold">Accurate Keyword Match Breakdown</h3>
          <div className="mb-5">
            <p className="mb-2 text-sm font-bold text-emerald-500">
              Matched Keywords ({analysis.matched_keywords.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {analysis.matched_keywords.map((kw) => (
                <span
                  key={kw}
                  className="rounded-full bg-emerald-500/15 px-3 py-1 text-sm font-bold text-emerald-500"
                >
                  {kw}
                </span>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-bold text-amber-500">
              Missing Keywords ({analysis.missing_keywords.length})
            </p>
            {analysis.missing_keywords.length === 0 ? (
              <p className="text-sm font-bold text-emerald-500">
                All JD keywords are matched!
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {analysis.missing_keywords.map((mk) => (
                  <div
                    key={mk.keyword}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-500/30 p-3 text-sm"
                  >
                    <div>
                      <span className="font-bold">{mk.keyword}</span>
                      <p className={`text-xs ${textMuted}`}>{mk.evidence}</p>
                    </div>
                    {onAddConfirmedKeyword && (
                      <button
                        type="button"
                        onClick={() => onAddConfirmedKeyword(mk.keyword)}
                        className="self-start rounded-lg bg-violet-600 px-3 py-1 text-xs font-bold text-white hover:bg-violet-500"
                      >
                        + I know this — Add
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface CareerChatMessage {
  role: "user" | "assistant";
  text: string;
  response?: CareerChatResponse;
}

function createSaiResumeDraft(): ResumeSchema {
  return {
    contact: {
      full_name: "",
      headline: "",
      email: "",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      website: "",
    },
    summary: "",
    experience: [],
    projects: [],
    skills: [],
    skill_categories: {
      Languages: [],
      "Frontend Skills": [],
      "Backend Skills": [],
      "Industry Knowledge": [],
      "Other Skills": [],
    },
    education: [],
    certifications: [],
    extra_sections: [{ title: "Achievements", bullets: [] }],
    section_order: ["summary", "extra:Achievements", "experience", "skills", "education", "projects"],
    structure_mode: "sai",
  };
}

function LineItemsEditor({
  label,
  items,
  onChange,
  inputCls,
  accentBtn,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  inputCls: string;
  accentBtn: string;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold">{label}</h4>
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold ${accentBtn}`}
        >
          <Plus className="mr-1 inline h-3.5 w-3.5" />
          Add {label.replace(/s$/, "")}
        </button>
      </div>
      <div className="space-y-2">
        {items.length === 0 && <p className="text-xs text-slate-500">None added yet.</p>}
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              value={item}
              onChange={(event) => {
                const next = [...items];
                next[index] = event.target.value;
                onChange(next);
              }}
              placeholder={`${label.replace(/s$/, "")} detail`}
              className={`w-full rounded-xl px-3 py-2 text-sm ${inputCls}`}
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
              aria-label={`Remove ${label.replace(/s$/, "")}`}
              className="rounded-lg p-2 text-red-500 hover:bg-red-500/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tab, setTab] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11>(1);
  const [editMode, setEditMode] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [rawText, setRawText] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [createDraft, setCreateDraft] = useState<ResumeSchema>(createSaiResumeDraft);
  const [createdResume, setCreatedResume] = useState<ResumeSchema | null>(null);
  const [githubUsername, setGithubUsername] = useState("");
  const [githubUsernameSuggestions, setGithubUsernameSuggestions] = useState<string[]>([]);
  const [workspaceQuery, setWorkspaceQuery] = useState("");
  const [targetRoleSuggestions, setTargetRoleSuggestions] = useState<string[]>([]);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authFullName, setAuthFullName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPhone, setAuthPhone] = useState("");
  const [authLocation, setAuthLocation] = useState("");
  const [authAge, setAuthAge] = useState("");
  const [authEducation, setAuthEducation] = useState("");
  const [authOtp, setAuthOtp] = useState("");
  const [authOtpPurpose, setAuthOtpPurpose] = useState<"signup" | "login" | null>(null);
  const [authOtpIdentifier, setAuthOtpIdentifier] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [jobData, setJobData] = useState<JobStatusResponse | null>(null);
  const [draftResume, setDraftResume] = useState<ResumeSchema | null>(null);
  const [history, setHistory] = useState<JobHistoryItem[]>([]);
  const [evidenceGraph, setEvidenceGraph] = useState<EvidenceGraphResponse | null>(null);
  const [resumeVersions, setResumeVersions] = useState<ResumeVersionItem[]>([]);
  const [careerGaps, setCareerGaps] = useState<CareerGapResponse | null>(null);
  const [careerRecommendations, setCareerRecommendations] = useState<CareerRecommendationsResponse | null>(null);
  const [interviewQuestions, setInterviewQuestions] = useState<InterviewQuestion[]>([]);
  const [selectedInterviewQuestion, setSelectedInterviewQuestion] = useState("");
  const [interviewAnswer, setInterviewAnswer] = useState("");
  const [interviewEvaluation, setInterviewEvaluation] = useState<InterviewEvaluationResult | null>(null);
  const [assistantIntent, setAssistantIntent] = useState("");
  const [chatMessages, setChatMessages] = useState<CareerChatMessage[]>([]);
  const [isChatSending, setIsChatSending] = useState(false);
  const [workflowResult, setWorkflowResult] = useState<Record<string, unknown> | null>(null);

  const [selectedRepos, setSelectedRepos] = useState<string[]>([]);
  const [confirmedSkills, setConfirmedSkills] = useState<string[]>([]);
  const [preserveOriginalProjects, setPreserveOriginalProjects] = useState(false);

  // Playful Pop Theme (Light & Dark Mode)
  const theme = darkMode
    ? {
        pageBg: "bg-slate-950 text-slate-100",
        sidebarBg: "bg-slate-900 border-r-2 border-amber-400/70 text-slate-100",
        headerBg: "bg-slate-900/95 backdrop-blur border-b-2 border-amber-400/70",
        cardBg: "rounded-2xl border-2 border-amber-400/70 bg-slate-900 shadow-[4px_4px_0px_0px_rgba(251,191,36,0.45)]",
        textMuted: "text-slate-400",
        accentBtn: "bg-violet-600 text-white border-2 border-amber-300 shadow-[3px_3px_0px_0px_rgba(251,191,36,0.6)] hover:bg-violet-500",
        tabActive: "bg-amber-400 text-slate-950 border-2 border-amber-200 shadow-[2px_2px_0px_0px_rgba(255,255,255,0.4)]",
        tabIdle: "bg-slate-900 text-slate-200 border-2 border-slate-700 hover:border-amber-400",
        inputCls: "border-2 border-slate-700 bg-slate-950 text-slate-100 placeholder:text-slate-500 focus:border-amber-400",
      }
    : {
        pageBg: "bg-gradient-to-br from-amber-50 via-rose-50 to-indigo-50 text-slate-900",
        sidebarBg: "bg-white/95 border-r-2 border-slate-900 text-slate-900",
        headerBg: "bg-white/90 backdrop-blur border-b-2 border-slate-900",
        cardBg: "rounded-2xl border-2 border-slate-900 bg-white shadow-[4px_4px_0px_0px_rgba(15,23,42,1)]",
        textMuted: "text-slate-600",
        accentBtn: "bg-violet-600 text-white border-2 border-slate-900 shadow-[3px_3px_0px_0px_rgba(15,23,42,1)] hover:bg-violet-500",
        tabActive: "bg-amber-300 text-slate-900 border-2 border-slate-900 shadow-[2px_2px_0px_0px_rgba(15,23,42,1)]",
        tabIdle: "bg-white text-slate-700 border-2 border-slate-900 hover:bg-amber-100",
        inputCls: "border-2 border-slate-900 bg-white text-slate-900 placeholder:text-slate-400 focus:border-violet-600",
      };

  const refreshHistory = useCallback(async () => {
    try {
      const items = await listJobs();
      setHistory(items);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gh = params.get("github");
    if (gh) {
      if (gh) setGithubUsername(gh);
      window.history.replaceState({}, "", "/");
    }
    getCurrentUser()
      .then((user) => {
        setAuthUser(user);
        setAuthLoading(false);
        if (user) refreshHistory();
      })
      .catch(() => setAuthLoading(false));
    getGitHubOAuthUrl().then(setOauthUrl).catch(() => {});
  }, [refreshHistory]);

  useEffect(() => {
    try {
      const savedGithub = JSON.parse(localStorage.getItem("rf_github_suggestions") || "[]");
      if (Array.isArray(savedGithub)) setGithubUsernameSuggestions(savedGithub.filter((value) => typeof value === "string"));
      const savedRoles = JSON.parse(localStorage.getItem("rf_role_suggestions") || "[]");
      if (Array.isArray(savedRoles)) setTargetRoleSuggestions(savedRoles.filter((value) => typeof value === "string"));
    } catch {
      setGithubUsernameSuggestions([]);
      setTargetRoleSuggestions([]);
    }
  }, []);

  useEffect(() => {
    if (!jobData?.job_id) return;
    if (tab === 8) {
      getCareerGaps(jobData.job_id).then(setCareerGaps).catch(() => setCareerGaps(null));
    } else if (tab === 9) {
      getCareerRecommendations(jobData.job_id)
        .then(setCareerRecommendations)
        .catch(() => setCareerRecommendations(null));
    } else if (tab === 10) {
      getInterview(jobData.job_id)
        .then((session) => {
          setInterviewQuestions(session.questions);
          setSelectedInterviewQuestion(session.questions[0]?.question || "");
        })
        .catch(() => setInterviewQuestions([]));
    }
  }, [tab, jobData?.job_id]);

  function requireAuthentication(): boolean {
    if (authUser && !authUser.is_guest) return true;
    setAuthMode("login");
    setAuthError("");
    setAuthModalOpen(true);
    return false;
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    if (authOtpPurpose) {
      if (!/^\d{4}$/.test(authOtp)) {
        setAuthError("Enter the 4-digit verification code.");
        return;
      }
      setAuthSubmitting(true);
      try {
        const user = await verifyAccountOtp({
          identifier: authOtpIdentifier,
          otp: authOtp,
          purpose: authOtpPurpose,
        });
        setAuthUser(user);
        setAuthModalOpen(false);
        setAuthOtpPurpose(null);
        setAuthOtp("");
        setAuthPassword("");
        await refreshHistory();
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : "Verification failed.");
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }
    if (authMode === "signup" && authPassword !== authConfirmPassword) {
      setAuthError("Passwords do not match.");
      return;
    }
    if (!authEmail.trim() && !authPhone.trim()) {
      setAuthError("Enter an email address or phone number.");
      return;
    }
    if (authEmail.trim()) {
      const email = authEmail.trim().toLowerCase();
      const validEmail = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
      if (!validEmail) {
        setAuthError("Enter a valid email address.");
        return;
      }
      const domain = email.split("@")[1];
      const typoDomains: Record<string, string> = {
        "gmail.co": "gmail.com",
        "gmail.con": "gmail.com",
        "gmal.com": "gmail.com",
        "gmial.com": "gmail.com",
        "outlook.co": "outlook.com",
        "yahoo.co": "yahoo.com",
        "hotmail.co": "hotmail.com",
      };
      if (typoDomains[domain]) {
        setAuthError(`Did you mean @${typoDomains[domain]}?`);
        return;
      }
    }
    if (authPhone.trim() && authPhone.replace(/\D/g, "").length < 8) {
      setAuthError("Enter a valid phone number.");
      return;
    }
    if (authMode === "signup" && authAge && (!/^\d+$/.test(authAge) || Number(authAge) < 13 || Number(authAge) > 120)) {
      setAuthError("Enter a valid age.");
      return;
    }
    setAuthSubmitting(true);
    try {
      const identifier = authEmail.trim() || authPhone.trim();
      const challenge = authMode === "login"
        ? await loginAccount({
            email: authEmail.trim() || undefined,
            phone: authPhone.trim() || undefined,
            password: authPassword,
          })
        : await registerAccount({
            full_name: authFullName,
            email: authEmail.trim() || undefined,
            phone: authPhone.trim() || undefined,
            location: authLocation.trim() || undefined,
            age: authAge ? Number(authAge) : undefined,
            education_level: authEducation.trim() || undefined,
            password: authPassword,
          });
      setAuthOtpPurpose(challenge.purpose as "signup" | "login");
      setAuthOtpIdentifier(identifier);
      setAuthOtp("");
      setAuthPassword("");
      setAuthConfirmPassword("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    await logoutAccount();
    setAuthUser(null);
    setJobData(null);
    setHistory([]);
  }

  async function loadHistoryJob(jobId: string) {
    setErrorMsg(null);
    setLoadingMsg("Loading saved session...");
    try {
      const data = await getJobStatus(jobId);
      setJobData(data);
      setDraftResume(data.tailored_resume);
      setEditMode(false);
      const [evidence, versions] = await Promise.all([
        getJobEvidence(jobId).catch(() => null),
        listResumeVersions(jobId).catch(() => ({ versions: [] })),
      ]);
      setEvidenceGraph(evidence);
      setResumeVersions(versions.versions);
      setLoadingMsg(null);
      if (data.tailored_resume) {
        setTab(3);
      } else if (data.ats_analysis) {
        setTab(2);
      }
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to load session");
    }
  }

  async function handleDeleteHistory(e: React.MouseEvent, jobId: string) {
    e.stopPropagation();
    try {
      await deleteJob(jobId);
      if (jobData?.job_id === jobId) {
        setJobData(null);
        setDraftResume(null);
        setTab(1);
      }
      await refreshHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete");
    }
  }

  function handleSelectedFile(selected: File | null) {
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
      setImagePreviewUrl(null);
    }
    if (!selected) {
      setFile(null);
      return;
    }
    const allowedExt = [".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg", ".webp"];
    const lower = selected.name.toLowerCase();
    if (!allowedExt.some((ext) => lower.endsWith(ext))) {
      setErrorMsg("Unsupported file type. Please upload PDF, DOCX, TXT, PNG, JPG, JPEG, or WEBP.");
      return;
    }
    if (selected.size > 10 * 1024 * 1024) {
      setErrorMsg("File is larger than 10 MB limit.");
      return;
    }
    setErrorMsg(null);
    setFile(selected);
    if (selected.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lower)) {
      setImagePreviewUrl(URL.createObjectURL(selected));
    }
  }

  function startNewTask() {
    setJobData(null);
    setDraftResume(null);
    handleSelectedFile(null);
    setRawText("");
    setTargetRole("");
    setJobDescription("");
    setCreateDraft(createSaiResumeDraft());
    setCreatedResume(null);
    setSelectedRepos([]);
    setConfirmedSkills([]);
    setErrorMsg(null);
    setEditMode(false);
    setTab(1);
  }

  async function pollUntil(jobId: string, targetStatuses: string[]) {
    for (let i = 0; i < 120; i++) {
      const status = await getJobStatus(jobId);
      setJobData(status);
      if (status.tailored_resume) setDraftResume(status.tailored_resume);
      setLoadingMsg(status.progress_message);
      if (status.status === "failed") {
        throw new Error(status.error_message || "Job failed");
      }
      if (targetStatuses.includes(status.status)) {
        return status;
      }
      await new Promise((r) => setTimeout(r, 900));
    }
    throw new Error("Timed out waiting for job completion");
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!requireAuthentication()) return;
    setErrorMsg(null);
    setGithubError(null);
    if (!file && rawText.trim().length < 30) {
      setErrorMsg("Please upload a resume (PDF/DOCX/TXT/Image) or paste your resume text.");
      return;
    }
    if (jobDescription.trim().length < 30) {
      setErrorMsg("Please paste a target Job Description (at least 30 characters).");
      return;
    }

    const cleanGh = githubUsername.trim().replace(/^@/, "");
    if (!cleanGh) {
      const msg = "Enter a valid GitHub profile name before starting the analysis.";
      setGithubError(msg);
      setErrorMsg(msg);
      return;
    }

    try {
      setLoadingMsg(`Checking GitHub profile "${cleanGh}"...`);
      await validateGitHubUsername(cleanGh);
      const nextGithubSuggestions = [
        cleanGh,
        ...githubUsernameSuggestions.filter((value) => value.toLowerCase() !== cleanGh.toLowerCase()),
      ].slice(0, 8);
      setGithubUsernameSuggestions(nextGithubSuggestions);
      localStorage.setItem("rf_github_suggestions", JSON.stringify(nextGithubSuggestions));
      if (targetRole.trim()) {
        const nextRoleSuggestions = [
          targetRole.trim(),
          ...targetRoleSuggestions.filter((value) => value.toLowerCase() !== targetRole.trim().toLowerCase()),
        ].slice(0, 8);
        setTargetRoleSuggestions(nextRoleSuggestions);
        localStorage.setItem("rf_role_suggestions", JSON.stringify(nextRoleSuggestions));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : `GitHub profile '${cleanGh}' was not found.`;
      setLoadingMsg(null);
      setGithubError(msg);
      setErrorMsg(msg);
      return;
    }

    try {
      setLoadingMsg("Uploading and parsing resume...");
      const uploaded = await uploadResume(file, rawText);

      setLoadingMsg("Checking Uploaded Resume ATS Score & GitHub...");
      const { job_id } = await startAnalysis({
        resume_id: uploaded.resume_id,
        job_description: jobDescription,
        target_role: targetRole,
        github_username: cleanGh,
      });

      const analyzed = await pollUntil(job_id, ["analyzed"]);
      const topRepos = (analyzed.matched_projects || [])
        .filter((r) => r.relevance_score >= 20)
        .slice(0, 3)
        .map((r) => r.repo_full_name);
      setSelectedRepos(topRepos);
      setConfirmedSkills([]);
      const [evidence, versions] = await Promise.all([
        getJobEvidence(job_id).catch(() => null),
        listResumeVersions(job_id).catch(() => ({ versions: [] })),
      ]);
      setEvidenceGraph(evidence);
      setResumeVersions(versions.versions);
      setLoadingMsg(null);
      await refreshHistory();
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  async function handleTailor() {
    if (!requireAuthentication()) return;
    if (!jobData) return;
    setErrorMsg(null);
    try {
      setLoadingMsg("Creating your ATS-friendly Resume...");
      await startTailor({
        job_id: jobData.job_id,
        selected_github_repos: selectedRepos,
        confirmed_skills: confirmedSkills,
        preserve_existing_projects: preserveOriginalProjects,
      });
      await pollUntil(jobData.job_id, ["completed"]);
      const [evidence, versions] = await Promise.all([
        getJobEvidence(jobData.job_id).catch(() => null),
        listResumeVersions(jobData.job_id).catch(() => ({ versions: [] })),
      ]);
      setEvidenceGraph(evidence);
      setResumeVersions(versions.versions);
      setLoadingMsg(null);
      setEditMode(false);
      await refreshHistory();
      setTab(3);
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Tailoring failed");
    }
  }

  function updateCreateDraft(resume: ResumeSchema) {
    setCreateDraft(resume);
    setCreatedResume(null);
  }

  async function handleCreateResume() {
    if (!requireAuthentication()) return;
    setErrorMsg(null);
    try {
      setLoadingMsg("Creating your resume...");
      const resume = await createResume(createDraft);
      setCreatedResume(resume);
      setLoadingMsg(null);
      setSaveToast("Your new resume is ready to download.");
      setTimeout(() => setSaveToast(null), 3000);
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to create resume");
    }
  }

  async function handleDownloadCreatedResume(format: "pdf" | "docx") {
    if (!requireAuthentication()) return;
    if (!createdResume) return;
    setErrorMsg(null);
    try {
      await downloadCreatedResume(createdResume, format);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}`);
    }
  }

  async function handleAddConfirmedKeywordFromATS(keyword: string) {
    if (!jobData || !draftResume) return;
    const normalizedKeyword = keyword.trim().toLowerCase();
    const exists = draftResume.skills.some((skill) => skill.trim().toLowerCase() === normalizedKeyword);
    const updatedSkills = exists ? draftResume.skills : [...draftResume.skills, keyword.trim()];
    const updatedCats = { ...(draftResume.skill_categories || {}) };
    if (Object.keys(updatedCats).length > 0) {
      const catName = "Additional Verified Skills";
      const categorySkills = updatedCats[catName] || [];
      if (!categorySkills.some((skill) => skill.trim().toLowerCase() === normalizedKeyword)) {
        updatedCats[catName] = [...categorySkills, keyword.trim()];
      }
    }
    if (exists && JSON.stringify(updatedCats) === JSON.stringify(draftResume.skill_categories || {})) return;
    const updatedResume: ResumeSchema = {
      ...draftResume,
      skills: updatedSkills,
      skill_categories: updatedCats,
    };
    setDraftResume(updatedResume);
    try {
      setLoadingMsg(`Adding "${keyword}" & updating ATS Score...`);
      const res = await saveTailoredResume(jobData.job_id, updatedResume);
      setJobData({
        ...jobData,
        tailored_resume: res.tailored_resume,
        after_ats_analysis: res.after_ats_analysis,
      });
      setDraftResume(res.tailored_resume);
      setLoadingMsg(null);
      setSaveToast(`Added "${keyword}" & updated ATS Score!`);
      setTimeout(() => setSaveToast(null), 2500);
      await refreshHistory();
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to add skill");
    }
  }

  async function handleSaveEdits() {
    if (!jobData || !draftResume) return;
    setErrorMsg(null);
    try {
      setLoadingMsg("Saving edits & recalculating Tailored ATS Score...");
      const res = await saveTailoredResume(jobData.job_id, draftResume);
      setJobData({
        ...jobData,
        tailored_resume: res.tailored_resume,
        after_ats_analysis: res.after_ats_analysis,
      });
      setDraftResume(res.tailored_resume);
      setEditMode(false);
      setLoadingMsg(null);
      setSaveToast("Saved & ATS Score updated!");
      setTimeout(() => setSaveToast(null), 3000);
      await refreshHistory();
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to save edits");
    }
  }

  async function removeProjectFromTailored(index: number) {
    if (!jobData || !draftResume) return;
    const updatedProjects = draftResume.projects.filter((_, idx) => idx !== index);
    const updatedResume = { ...draftResume, projects: updatedProjects };
    setDraftResume(updatedResume);
    try {
      const res = await saveTailoredResume(jobData.job_id, updatedResume);
      setJobData({
        ...jobData,
        tailored_resume: res.tailored_resume,
        after_ats_analysis: res.after_ats_analysis,
      });
    } catch {
      // ignore
    }
  }

  async function handleRestoreVersion(versionId: string) {
    if (!jobData) return;
    try {
      setLoadingMsg("Restoring resume version...");
      await restoreResumeVersion(jobData.job_id, versionId);
      await loadHistoryJob(jobData.job_id);
      setLoadingMsg(null);
      setSaveToast("Resume version restored.");
      setTimeout(() => setSaveToast(null), 2500);
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to restore version");
    }
  }

  async function handleSendChat() {
    if (!jobData || !assistantIntent.trim() || isChatSending) return;
    const message = assistantIntent.trim();
    setChatMessages((messages) => [...messages, { role: "user", text: message }]);
    setAssistantIntent("");
    setIsChatSending(true);
    try {
      setLoadingMsg("Thinking...");
      const response = await sendCareerChat(jobData.job_id, message);
      setChatMessages((messages) => [
        ...messages,
        { role: "assistant", text: response.reply, response },
      ]);
    } catch (err) {
      setChatMessages((messages) => [
        ...messages,
        { role: "assistant", text: err instanceof Error ? err.message : "I could not answer that question." },
      ]);
    } finally {
      setIsChatSending(false);
      setLoadingMsg(null);
    }
  }

  async function handleStartWorkflow() {
    if (!assistantIntent.trim()) return;
    try {
      setLoadingMsg("Running the career assistant workflow...");
      const result = await startAgentWorkflow({
        intent: assistantIntent,
        job_id: jobData?.job_id,
        resume_id: undefined,
      });
      setWorkflowResult(result);
      setLoadingMsg(null);
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to start workflow");
    }
  }

  async function handleWorkflowApproval(approved: boolean) {
    if (!workflowResult?.workflow_id) return;
    try {
      const result = await approveAgentWorkflow(String(workflowResult.workflow_id), approved);
      setWorkflowResult({ ...workflowResult, ...result });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update workflow approval");
    }
  }

  async function handleEvaluateInterviewAnswer() {
    if (!jobData || !interviewAnswer.trim()) return;
    try {
      setLoadingMsg("Evaluating your answer...");
      const result = await evaluateInterviewAnswer(
        jobData.job_id,
        interviewAnswer,
        ["job_description"],
        selectedInterviewQuestion,
      );
      setInterviewEvaluation(result);
      setLoadingMsg(null);
    } catch (err) {
      setLoadingMsg(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to evaluate answer");
    }
  }

  function toggleRepo(fullName: string) {
    setSelectedRepos((prev) =>
      prev.includes(fullName) ? prev.filter((x) => x !== fullName) : [...prev, fullName]
    );
  }

  function toggleSkill(skill: string) {
    setConfirmedSkills((prev) =>
      prev.includes(skill) ? prev.filter((x) => x !== skill) : [...prev, skill]
    );
  }

  return (
    <>
    <div className={`flex min-h-screen transition-colors duration-200 ${theme.pageBg}`}>
      {/* ChatGPT-Style History Sidebar with Delete */}
      {sidebarOpen && (
        <aside className={`flex w-80 shrink-0 flex-col p-4 ${theme.sidebarBg}`}>
          <button
            type="button"
            onClick={startNewTask}
            className={`mb-4 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${theme.accentBtn}`}
          >
            <Plus className="h-4 w-4" />
            New Resume Task
          </button>

          <div className="mb-3">
            <input
              type="search"
              value={workspaceQuery}
              onChange={(event) => setWorkspaceQuery(event.target.value)}
              placeholder="Search workspace or previous actions..."
              className={`w-full rounded-xl px-3 py-2 text-xs focus:outline-none ${theme.inputCls}`}
            />
          </div>

          <div className="mb-4">
            <div className="mb-2 px-1 text-xs font-bold uppercase tracking-wider opacity-70">
              Workspace
            </div>
            <nav className="space-y-1.5" aria-label="Workspace sections">
              {[
                { num: 1, label: "Upload Resume", icon: Upload },
                { num: 2, label: "GitHub Projects", icon: Github },
                { num: 3, label: "Resume Editor", icon: Edit3 },
                { num: 4, label: "ATS Score", icon: BarChart3 },
                { num: 5, label: "Create Resume", icon: Plus },
                { num: 6, label: "Evidence Explorer", icon: ShieldCheck },
                { num: 7, label: "Resume Versions", icon: History },
                { num: 8, label: "Career Gap Analysis", icon: BarChart3 },
                { num: 9, label: "Projects & Learning", icon: Sparkles },
                { num: 10, label: "Interview Prep", icon: FileText },
                { num: 11, label: "AI Career Assistant", icon: Sparkles },
              ].filter((item) =>
                !workspaceQuery.trim()
                  ? true
                  : item.label.toLowerCase().includes(workspaceQuery.trim().toLowerCase())
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.num}
                    type="button"
                    onClick={() => setTab(item.num as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11)}
                    className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold transition ${
                      tab === item.num ? theme.tabActive : theme.tabIdle
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mb-2 border-t border-slate-500/20 pt-3">
          <div className="mb-2 flex items-center gap-2 px-1 text-xs font-bold uppercase tracking-wider opacity-70">
            <History className="h-3.5 w-3.5" />
            Previous Resumes
          </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {history.length === 0 ? (
              <p className="px-2 py-4 text-xs opacity-60">
                Your past resume analyses and tailored PDFs will appear here.
              </p>
            ) : (
              history
                .filter((item) =>
                  !workspaceQuery.trim()
                    ? true
                    : `${item.target_role} ${item.status} ${item.candidate_name}`
                        .toLowerCase()
                        .includes(workspaceQuery.trim().toLowerCase())
                )
                .map((item) => {
                const isActive = jobData?.job_id === item.job_id;
                return (
                  <div
                    key={item.job_id}
                    onClick={() => loadHistoryJob(item.job_id)}
                    className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs transition ${
                      isActive ? "bg-violet-600 text-white" : "hover:bg-slate-500/15"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold">{item.target_role}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] opacity-80">
                        <span>{item.status}</span>
                        {item.after_score !== null ? (
                          <span className="rounded bg-black/20 px-1.5 py-0.5 font-bold">
                            New ATS {item.after_score}
                          </span>
                        ) : (
                          item.before_score !== null && (
                            <span className="rounded bg-black/20 px-1.5 py-0.5 font-bold">
                              Old ATS {item.before_score}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteHistory(e, item.job_id)}
                      className="rounded-lg p-1.5 opacity-60 hover:bg-red-500/20 hover:text-red-400 hover:opacity-100"
                      title="Delete this saved work"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className={`sticky top-0 z-10 px-6 py-3.5 ${theme.headerBg}`}>
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="rounded-lg p-2 hover:bg-slate-500/15"
                title="Toggle History Sidebar"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">ResumeForge AI</h1>
                <p className={`text-sm ${theme.textMuted}`}>
                  Truth-Grounded ATS Resume Builder & Honest Checker
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${theme.tabIdle}`}
              >
                {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-violet-600" />}
                {darkMode ? "Light Mode" : "Dark Mode"}
              </button>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-500">
                <ShieldCheck className="h-3.5 w-3.5" />
                Zero Hallucination
              </span>

              {!authLoading && authUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold ${theme.tabIdle}`}
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-600 text-xs font-black text-white">
                    {(authUser.full_name || authUser.email || "U").charAt(0).toUpperCase()}
                  </span>
                  <span className="text-left">
                    <span className="block">{authUser.full_name || authUser.email || "Account"}</span>
                    {(authUser.location || authUser.education_level) && (
                      <span className={`block max-w-40 truncate text-[10px] font-normal ${theme.textMuted}`}>
                        {[authUser.location, authUser.education_level].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  <span className="opacity-60">Logout</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                    setAuthModalOpen(true);
                  }}
                  className={theme.accentBtn + " rounded-xl px-3 py-1.5 text-xs"}
                >
                  Login
                </button>
              )}

              {oauthUrl && (
                <a
                  href={oauthUrl}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${theme.tabIdle}`}
                >
                  <Github className="h-4 w-4" />
                  GitHub OAuth
                </a>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-7">
          {errorMsg && (
            <div className="mb-6 flex items-center gap-2 rounded-xl border-2 border-red-500 bg-red-500/15 px-4 py-3 text-sm font-bold text-red-500">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {saveToast && (
            <div className="mb-6 flex items-center gap-2 rounded-xl border-2 border-emerald-500 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-500">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveToast}</span>
            </div>
          )}

          {loadingMsg && (
            <div className="mb-6 flex items-center gap-3 rounded-xl border-2 border-violet-500 bg-violet-500/15 px-4 py-3 text-sm font-bold text-violet-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{loadingMsg}</span>
            </div>
          )}

          {/* TAB 1: UPLOAD & ACCURATE OLD RESUME ATS CHECKER */}
          {tab === 1 && (
            <div className="space-y-8">
              <form onSubmit={handleAnalyze} className="grid gap-6 md:grid-cols-2">
                <div className={`p-6 ${theme.cardBg}`}>
                  <h2 className="mb-4 flex items-center gap-2 text-base font-bold">
                    <Upload className="h-4 w-4 text-violet-500" />
                    Your Uploaded Resume
                  </h2>

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const dropped = e.dataTransfer.files?.[0] || null;
                      handleSelectedFile(dropped);
                    }}
                    className={`relative mb-4 rounded-xl border-2 border-dashed p-6 text-center transition ${
                      isDragging
                        ? "scale-[1.01] border-violet-500 bg-violet-500/15"
                        : "border-slate-400/70 hover:border-violet-500"
                    }`}
                  >
                    <label className="flex cursor-pointer flex-col items-center justify-center">
                      {imagePreviewUrl ? (
                        <img
                          src={imagePreviewUrl}
                          alt="Resume preview"
                          className="mb-3 max-h-40 rounded-lg border border-slate-300 object-contain shadow-sm"
                        />
                      ) : file ? (
                        <FileText className="mb-2 h-10 w-10 text-violet-500" />
                      ) : (
                        <div className="mb-2 flex items-center gap-2 text-violet-500">
                          <FileText className="h-8 w-8" />
                          <ImageIcon className="h-8 w-8" />
                        </div>
                      )}

                      <span className="text-sm font-bold">
                        {isDragging
                          ? "Drop your resume file or image here!"
                          : file
                          ? `${file.name} (${(file.size / 1024).toFixed(0)} KB)`
                          : "Drag & drop your Resume (PDF, DOCX, TXT) or Image (PNG, JPG, WEBP)"}
                      </span>
                      <span className={`mt-1 text-xs ${theme.textMuted}`}>
                        {file ? "Click or drop another file to replace" : "or click to browse • max 10 MB"}
                      </span>

                      <input
                        type="file"
                        accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => handleSelectedFile(e.target.files?.[0] || null)}
                      />
                    </label>

                    {file && (
                      <button
                        type="button"
                        onClick={() => handleSelectedFile(null)}
                        className="absolute right-2.5 top-2.5 rounded-full bg-red-500/15 p-1.5 text-red-500 hover:bg-red-500/25"
                        title="Remove file"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="mb-4">
                    <label className={`mb-1 block text-xs font-bold ${theme.textMuted}`}>
                      Or paste resume text directly
                    </label>
                    <textarea
                      rows={6}
                      value={rawText}
                      onChange={(e) => setRawText(e.target.value)}
                      placeholder="Paste your current resume text here..."
                      className={`w-full rounded-xl p-3 text-sm focus:outline-none ${theme.inputCls}`}
                    />
                  </div>

                  <div className="relative">
                    <label className={`mb-1 flex items-center gap-1.5 text-xs font-bold ${theme.textMuted}`}>
                      <Github className="h-3.5 w-3.5" />
                      GitHub Username <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={githubUsername}
                      onChange={(e) => {
                        setGithubUsername(e.target.value);
                        if (githubError) setGithubError(null);
                      }}
                      placeholder="e.g. jillasrivardhan"
                      className={`w-full rounded-xl px-3 py-2 text-sm focus:outline-none ${
                        githubError ? "border-2 border-red-500 bg-red-500/10" : theme.inputCls
                      }`}
                    />
                    {githubUsername.length === 0 && githubUsernameSuggestions.length > 0 && (
                      <div className={`absolute z-20 mt-1 w-full rounded-xl p-1.5 shadow-lg ${theme.cardBg}`}>
                        <p className={`px-2 py-1 text-[10px] font-bold uppercase ${theme.textMuted}`}>
                          Previously used
                        </p>
                        {githubUsernameSuggestions.slice(0, 5).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => setGithubUsername(suggestion)}
                            className="w-full rounded-lg px-2 py-1.5 text-left text-xs font-bold hover:bg-violet-500/10"
                          >
                            @{suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                    {githubError && (
                      <p className="mt-1.5 flex items-center gap-1.5 text-xs font-bold text-red-500">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{githubError}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className={`flex flex-col p-6 ${theme.cardBg}`}>
                  <h2 className="mb-4 text-base font-bold">Target Job Description</h2>

                  <div className="relative mb-3">
                    <input
                      type="text"
                      value={targetRole}
                      onChange={(e) => setTargetRole(e.target.value)}
                      placeholder="Target Role Title (e.g. AI / ML Engineer)"
                      className={`w-full rounded-xl px-3 py-2 text-sm focus:outline-none ${theme.inputCls}`}
                    />
                    {targetRole.length === 0 && targetRoleSuggestions.length > 0 && (
                      <div className={`absolute z-20 mt-1 w-full rounded-xl p-1.5 shadow-lg ${theme.cardBg}`}>
                        {targetRoleSuggestions.slice(0, 5).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => setTargetRole(suggestion)}
                            className="w-full rounded-lg px-2 py-1.5 text-left text-xs font-bold hover:bg-violet-500/10"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <textarea
                    rows={11}
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                    placeholder="Paste the full Job Description here..."
                    className={`mb-4 w-full flex-1 rounded-xl p-3 text-sm focus:outline-none ${theme.inputCls}`}
                  />

                  <button
                    type="submit"
                    disabled={Boolean(loadingMsg)}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50 ${theme.accentBtn}`}
                  >
                    Check Uploaded Resume ATS & Match GitHub
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </form>

              {jobData?.ats_analysis && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold">Uploaded Resume ATS Result</h2>
                    <button
                      type="button"
                      onClick={() => setTab(2)}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${theme.accentBtn}`}
                    >
                      Proceed to GitHub Projects
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ATSScorePanel
                    title="Uploaded Resume ATS Score"
                    analysis={jobData.ats_analysis}
                    cardBg={theme.cardBg}
                    textMuted={theme.textMuted}
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 2: GITHUB PROJECTS & TAILOR */}
          {tab === 2 && !jobData?.ats_analysis && (
            <div className={`p-10 text-center ${theme.cardBg}`}>
              <p className="text-base font-bold">No analysis loaded yet.</p>
              <p className={`mt-1 text-sm ${theme.textMuted}`}>
                Upload your resume in Tab 1 or select a previous task from the left sidebar.
              </p>
            </div>
          )}

          {tab === 2 && jobData?.ats_analysis && (
            <div className="space-y-6">
              <div className={`p-6 ${theme.cardBg}`}>
                <h3 className="mb-2 text-base font-bold">Confirm Missing Skills (Zero-Hallucination Check)</h3>
                <p className={`mb-3 text-xs ${theme.textMuted}`}>
                  Only check skills you genuinely know. Unchecked missing skills will NOT be fabricated.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                  {jobData.ats_analysis.missing_keywords.map((mk) => (
                    <label
                      key={mk.keyword}
                      className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-500/30 p-2.5 text-xs hover:bg-slate-500/10"
                    >
                      <input
                        type="checkbox"
                        checked={confirmedSkills.includes(mk.keyword)}
                        onChange={() => toggleSkill(mk.keyword)}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="font-bold">{mk.keyword}</span>
                        <p className={`text-[11px] ${theme.textMuted}`}>{mk.evidence}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className={`p-6 ${theme.cardBg}`}>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-base font-bold">
                      <Github className="h-4 w-4" />
                      Select GitHub Projects for Your New Resume
                    </h3>
                    <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={preserveOriginalProjects}
                        onChange={(e) => setPreserveOriginalProjects(e.target.checked)}
                      />
                      <span>
                        Also keep all projects from my old resume (leave unchecked to use ONLY the projects selected below)
                      </span>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={handleTailor}
                    disabled={Boolean(loadingMsg)}
                    className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-base font-bold disabled:opacity-50 ${theme.accentBtn}`}
                  >
                    Create Resume
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>

                {!jobData.matched_projects?.length ? (
                  <p className={`text-sm ${theme.textMuted}`}>
                    No GitHub repos loaded. Enter your GitHub username in Tab 1 to match projects.
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {jobData.matched_projects.map((repo) => (
                      <label
                        key={repo.repo_full_name}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition ${
                          selectedRepos.includes(repo.repo_full_name)
                            ? "border-violet-500 bg-violet-500/10"
                            : "border-slate-500/30 hover:bg-slate-500/10"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedRepos.includes(repo.repo_full_name)}
                          onChange={() => toggleRepo(repo.repo_full_name)}
                          className="mt-1"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-bold">{repo.name}</span>
                            <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-xs font-bold text-violet-400">
                              {repo.relevance_score}% match
                            </span>
                          </div>
                          <p className={`mt-1 text-xs ${theme.textMuted}`}>{repo.relevance_reason}</p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: EDITABLE TAILORED RESUME (DELOITTE STRUCTURE) & EXPORT */}
          {tab === 3 && !draftResume && (
            <div className={`p-10 text-center ${theme.cardBg}`}>
              <p className="text-base font-bold">No tailored resume created yet.</p>
              <p className={`mt-1 text-sm ${theme.textMuted}`}>
                Click &quot;Create Resume&quot; in Tab 2, or pick a saved session from the sidebar.
              </p>
            </div>
          )}

          {tab === 3 && draftResume && jobData && (() => {
            const missingSource = jobData.tailored_resume ?? draftResume;
            const missingFields: Array<{ key: string; label: string; placeholder: string; value: string; onChange: (v: string) => void }> = [];
            if (!missingSource.contact.full_name?.trim()) {
              missingFields.push({
                key: "full_name",
                label: "Full Name",
                placeholder: "Enter your full name",
                value: draftResume.contact.full_name,
                onChange: (v) => setDraftResume({ ...draftResume, contact: { ...draftResume.contact, full_name: v } }),
              });
            }
            if (!missingSource.contact.email?.trim()) {
              missingFields.push({
                key: "email",
                label: "Email Address",
                placeholder: "you@example.com",
                value: draftResume.contact.email,
                onChange: (v) => setDraftResume({ ...draftResume, contact: { ...draftResume.contact, email: v } }),
              });
            }
            if (!missingSource.contact.phone?.trim()) {
              missingFields.push({
                key: "phone",
                label: "Phone Number",
                placeholder: "+91 XXXXXXXXXX",
                value: draftResume.contact.phone,
                onChange: (v) => setDraftResume({ ...draftResume, contact: { ...draftResume.contact, phone: v } }),
              });
            }
            if (!missingSource.contact.location?.trim()) {
              missingFields.push({
                key: "location",
                label: "Location (City, Country)",
                placeholder: "e.g. Hyderabad, India",
                value: draftResume.contact.location,
                onChange: (v) => setDraftResume({ ...draftResume, contact: { ...draftResume.contact, location: v } }),
              });
            }
            if (!missingSource.contact.linkedin?.trim()) {
              missingFields.push({
                key: "linkedin",
                label: "LinkedIn Profile URL",
                placeholder: "https://linkedin.com/in/your-profile",
                value: draftResume.contact.linkedin,
                onChange: (v) => setDraftResume({ ...draftResume, contact: { ...draftResume.contact, linkedin: v } }),
              });
            }
            if (!missingSource.contact.github?.trim()) {
              missingFields.push({
                key: "github",
                label: "GitHub Profile URL",
                placeholder: "https://github.com/your-username",
                value: draftResume.contact.github,
                onChange: (v) => setDraftResume({ ...draftResume, contact: { ...draftResume.contact, github: v } }),
              });
            }
            if (!missingSource.summary?.trim()) {
              missingFields.push({
                key: "summary",
                label: "Professional Summary",
                placeholder: "Write a 2-3 sentence summary about your background & goals",
                value: draftResume.summary,
                onChange: (v) => setDraftResume({ ...draftResume, summary: v }),
              });
            }

            const orderedSections = Array.from(
              new Set([
                ...(draftResume.section_order || []),
                "summary",
                "skills",
                "experience",
                "projects",
                "education",
                "certifications",
                ...(draftResume.extra_sections || []).map((e) => `extra:${e.title}`),
              ])
            );

            return (
            <div className="space-y-6">
              {missingFields.length > 0 && (
                <div className="rounded-2xl border-2 border-amber-400 bg-amber-500/10 p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-2 text-base font-bold text-amber-600 dark:text-amber-300">
                        <AlertTriangle className="h-4 w-4" />
                        Missing Resume Details — Please Fill In Before Downloading
                      </h3>
                      <p className={`text-xs ${theme.textMuted}`}>
                        We noticed {missingFields.length} required detail(s) missing from your resume. Enter them below and click Save!
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveEdits}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${theme.accentBtn}`}
                    >
                      <Save className="h-4 w-4" />
                      Save Missing Details
                    </button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {missingFields.map((mf) => (
                      <div key={mf.key}>
                        <label className="mb-1 block text-xs font-bold">{mf.label}</label>
                        <input
                          value={mf.value}
                          onChange={(e) => mf.onChange(e.target.value)}
                          placeholder={mf.placeholder}
                          className={`w-full rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={`flex flex-wrap items-center justify-between gap-4 p-4 ${theme.cardBg}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-500">
                    {draftResume.structure_mode === "deloitte"
                      ? "Structure: Default Template (from typed text)"
                      : "Structure: Copied from Your Uploaded Resume"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditMode((v) => !v)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${
                      editMode ? theme.tabActive : theme.tabIdle
                    }`}
                  >
                    {editMode ? <Eye className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
                    {editMode ? "Preview Resume" : "Edit Resume"}
                  </button>

                  {editMode && (
                    <button
                      type="button"
                      onClick={handleSaveEdits}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${theme.accentBtn}`}
                    >
                      <Save className="h-4 w-4" />
                      Save Edits & Update ATS
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setTab(4)}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${theme.tabIdle}`}
                  >
                    <BarChart3 className="h-4 w-4" />
                    View New Resume ATS Score ({jobData.after_ats_analysis?.overall_score ?? "-"})
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => downloadExport(jobData.job_id, "pdf")}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${theme.accentBtn}`}
                  >
                    <Download className="h-4 w-4" />
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadExport(jobData.job_id, "docx")}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${theme.tabIdle}`}
                  >
                    <Download className="h-4 w-4" />
                    Download DOCX
                  </button>
                </div>
              </div>

              {editMode ? (
                /* EDIT MODE */
                <div className={`space-y-5 p-6 ${theme.cardBg}`}>
                  <div className="grid gap-3 md:grid-cols-2">
                    <input
                      value={draftResume.contact.full_name}
                      onChange={(e) =>
                        setDraftResume({
                          ...draftResume,
                          contact: { ...draftResume.contact, full_name: e.target.value },
                        })
                      }
                      placeholder="Full Name"
                      className={`rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                    />
                    <input
                      value={draftResume.contact.headline || ""}
                      onChange={(e) =>
                        setDraftResume({
                          ...draftResume,
                          contact: { ...draftResume.contact, headline: e.target.value },
                        })
                      }
                      placeholder="Headline (e.g. Python Developer | Machine Learning)"
                      className={`rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                    />
                    <input
                      value={draftResume.contact.email}
                      onChange={(e) =>
                        setDraftResume({
                          ...draftResume,
                          contact: { ...draftResume.contact, email: e.target.value },
                        })
                      }
                      placeholder="Email"
                      className={`rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                    />
                    <input
                      value={draftResume.contact.phone}
                      onChange={(e) =>
                        setDraftResume({
                          ...draftResume,
                          contact: { ...draftResume.contact, phone: e.target.value },
                        })
                      }
                      placeholder="Phone"
                      className={`rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold">Professional Summary</label>
                    <textarea
                      rows={4}
                      value={draftResume.summary}
                      onChange={(e) => setDraftResume({ ...draftResume, summary: e.target.value })}
                      className={`w-full rounded-xl p-3 text-sm ${theme.inputCls}`}
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold">Skills (comma-separated)</label>
                    <input
                      value={draftResume.skills.join(", ")}
                      onChange={(e) =>
                        setDraftResume({
                          ...draftResume,
                          skills: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className={`w-full rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                    />
                  </div>

                  <div className="space-y-4">
                    <h4 className="text-sm font-bold">Projects</h4>
                    {draftResume.projects.map((proj, pi) => (
                      <div key={pi} className="space-y-2 rounded-xl border border-slate-500/30 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <input
                            value={proj.name}
                            onChange={(e) => {
                              const next = [...draftResume.projects];
                              next[pi] = { ...proj, name: e.target.value };
                              setDraftResume({ ...draftResume, projects: next });
                            }}
                            className={`flex-1 rounded-xl px-3 py-1.5 text-sm font-bold ${theme.inputCls}`}
                          />
                          <button
                            type="button"
                            onClick={() => removeProjectFromTailored(pi)}
                            className="rounded-lg bg-red-500/15 px-2.5 py-1.5 text-xs font-bold text-red-500"
                          >
                            Delete Project
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={proj.bullets.join("\n")}
                          onChange={(e) => {
                            const next = [...draftResume.projects];
                            next[pi] = {
                              ...proj,
                              bullets: e.target.value.split("\n").filter((b) => b.trim()),
                            };
                            setDraftResume({ ...draftResume, projects: next });
                          }}
                          placeholder="One bullet per line..."
                          className={`w-full rounded-xl p-2.5 text-xs ${theme.inputCls}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* DELOITTE STRUCTURE PAPER PREVIEW */
                <div className="mx-auto max-w-4xl rounded-2xl border-2 border-slate-900 bg-white p-10 text-slate-900 shadow-lg">
                  <div className="text-center">
                    <h2 className="text-2xl font-bold uppercase tracking-wide text-slate-900">
                      {draftResume.contact.full_name || "Candidate Name"}
                    </h2>
                    {draftResume.contact.headline && (
                      <p className="mt-0.5 text-sm font-bold text-slate-700">
                        {draftResume.contact.headline}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-600">
                      {[
                        draftResume.contact.location,
                        draftResume.contact.phone,
                        draftResume.contact.email,
                      ]
                        .filter(Boolean)
                        .join(" | ")}
                    </p>
                    {(draftResume.contact.linkedin || draftResume.contact.github) && (
                      <p className="mt-0.5 text-xs text-slate-600">
                        {[
                          draftResume.contact.linkedin ? `LinkedIn: ${draftResume.contact.linkedin}` : "",
                          draftResume.contact.github ? `GitHub: ${draftResume.contact.github}` : "",
                        ]
                          .filter(Boolean)
                          .join(" | ")}
                      </p>
                    )}
                  </div>

                  {orderedSections.map((sec) => {
                    if (sec === "summary" && draftResume.summary) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            Professional Summary
                          </h3>
                          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{draftResume.summary}</p>
                        </section>
                      );
                    }
                    if (
                      sec === "skills" &&
                      (Object.keys(draftResume.skill_categories || {}).length > 0 || draftResume.skills.length > 0)
                    ) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            Technical Skills
                          </h3>
                          {Object.keys(draftResume.skill_categories || {}).length > 0 ? (
                            <div className="mt-1.5 space-y-1 text-sm text-slate-700">
                              {Object.entries(draftResume.skill_categories || {}).map(([cat, items]) => (
                                <p key={cat}>
                                  <strong className="text-slate-900">{cat}:</strong> {items.join(", ")}
                                </p>
                              ))}
                            </div>
                          ) : (
                            <p className="mt-1.5 text-sm text-slate-700">{draftResume.skills.join(", ")}</p>
                          )}
                        </section>
                      );
                    }
                    if (sec === "experience" && draftResume.experience.length > 0) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            Experience
                          </h3>
                          <div className="mt-2 space-y-3">
                            {draftResume.experience.map((exp, i) => (
                              <div key={i}>
                                <div className="flex justify-between text-sm font-bold text-slate-900">
                                  <span>
                                    {exp.title}
                                    {exp.company ? ` | ${exp.company}` : ""}
                                  </span>
                                  <span className="text-xs font-normal text-slate-500">
                                    {[exp.start_date, exp.end_date].filter(Boolean).join(" – ")}
                                  </span>
                                </div>
                                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
                                  {exp.bullets.map((b, bi) => (
                                    <li key={bi}>{b}</li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        </section>
                      );
                    }
                    if (sec === "projects" && draftResume.projects.length > 0) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            Projects
                          </h3>
                          <div className="mt-2 space-y-3">
                            {draftResume.projects.map((proj, i) => (
                              <div key={i}>
                                <p className="text-sm text-slate-900">
                                  <strong>{proj.name}</strong>
                                  {proj.tech_stack.length > 0 && (
                                    <span className="italic text-slate-700">
                                      {" "}
                                      | {proj.tech_stack.slice(0, 6).join(", ")}
                                    </span>
                                  )}
                                </p>
                                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
                                  {proj.bullets.map((b, bi) => (
                                    <li key={bi}>{b}</li>
                                  ))}
                                </ul>
                                {proj.url && <p className="mt-0.5 text-xs text-indigo-600">GitHub: {proj.url}</p>}
                              </div>
                            ))}
                          </div>
                        </section>
                      );
                    }
                    if (sec === "education" && draftResume.education.length > 0) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            Education
                          </h3>
                          <div className="mt-1.5 space-y-1 text-sm text-slate-700">
                            {draftResume.education.map((edu, i) => (
                              <p key={i}>
                                <strong>{edu.institution}</strong> | {edu.degree}
                                {edu.field_of_study ? `, ${edu.field_of_study}` : ""}
                                {edu.graduation_date ? ` | Expected Graduation: ${edu.graduation_date}` : ""}
                              </p>
                            ))}
                          </div>
                        </section>
                      );
                    }
                    if (sec === "certifications" && draftResume.certifications.length > 0) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            Certifications
                          </h3>
                          <p className="mt-1.5 text-sm text-slate-700">{draftResume.certifications.join(", ")}</p>
                        </section>
                      );
                    }
                    const ex = (draftResume.extra_sections || []).find((e) => `extra:${e.title}` === sec);
                    if (ex && ex.bullets.length > 0) {
                      return (
                        <section key={sec} className="mt-5">
                          <h3 className="border-b border-slate-400 pb-0.5 text-xs font-bold uppercase tracking-wider text-slate-900">
                            {ex.title}
                          </h3>
                          <p className="mt-1.5 text-sm text-slate-700">{ex.bullets.join(" • ")}</p>
                        </section>
                      );
                    }
                    return null;
                  })}
                </div>
              )}
            </div>
            );
          })()}

          {/* TAB 4: DEDICATED NEW TAILORED RESUME ATS SCORE SECTION */}
          {tab === 4 && !jobData?.after_ats_analysis && (
            <div className={`p-10 text-center ${theme.cardBg}`}>
              <p className="text-base font-bold">No tailored resume ATS score yet.</p>
              <p className={`mt-1 text-sm ${theme.textMuted}`}>
                Generate your tailored resume in Tab 2 first to see its dedicated ATS score here.
              </p>
            </div>
          )}

          {tab === 4 && jobData?.after_ats_analysis && (
            <ATSScorePanel
              title="New Tailored Resume ATS Score"
              analysis={jobData.after_ats_analysis}
              compareScore={jobData.ats_analysis?.overall_score}
              cardBg={theme.cardBg}
              textMuted={theme.textMuted}
              onAddConfirmedKeyword={handleAddConfirmedKeywordFromATS}
            />
          )}

          {tab === 5 && (
            <div className="space-y-6">
              <div className={`p-6 ${theme.cardBg}`}>
                <div className="mb-5">
                  <h2 className="text-lg font-bold">Create a New Resume</h2>
                  <p className={`mt-1 text-sm ${theme.textMuted}`}>
                    Fill in the sections below. The generated resume follows the Sai sample layout; repeated experience, achievement, education, and project entries can be added as needed.
                  </p>
                </div>

                <section className="mb-6">
                  <h3 className="mb-3 border-b border-slate-400/50 pb-2 text-base font-bold">Contact Details</h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    {([
                      ["full_name", "Full name", "Your full name"],
                      ["headline", "Professional title", "e.g. Front-End Developer"],
                      ["email", "Email", "you@example.com"],
                      ["phone", "Phone", "Your phone number"],
                      ["linkedin", "LinkedIn URL", "https://linkedin.com/in/..."],
                      ["github", "GitHub URL", "https://github.com/..."],
                      ["website", "Website (optional)", "https://..."],
                      ["location", "Location (optional)", "City, Country"],
                    ] as const).map(([key, label, placeholder]) => (
                      <label key={key} className="block text-xs font-bold">
                        {label}
                        <input
                          value={createDraft.contact[key]}
                          onChange={(event) =>
                            updateCreateDraft({
                              ...createDraft,
                              contact: { ...createDraft.contact, [key]: event.target.value },
                            })
                          }
                          placeholder={placeholder}
                          className={`mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal ${theme.inputCls}`}
                        />
                      </label>
                    ))}
                  </div>
                </section>

                <section className="mb-6">
                  <h3 className="mb-2 border-b border-slate-400/50 pb-2 text-base font-bold">Summary</h3>
                  <textarea
                    rows={4}
                    value={createDraft.summary}
                    onChange={(event) =>
                      updateCreateDraft({ ...createDraft, summary: event.target.value })
                    }
                    placeholder="Write a concise professional summary."
                    className={`w-full rounded-xl p-3 text-sm ${theme.inputCls}`}
                  />
                </section>

                <section className="mb-6">
                  <div className="mb-3 flex items-center justify-between border-b border-slate-400/50 pb-2">
                    <h3 className="text-base font-bold">Achievements</h3>
                    <button
                      type="button"
                      onClick={() => {
                        const achievementSection = createDraft.extra_sections?.[0] ?? { title: "Achievements", bullets: [] };
                        updateCreateDraft({
                          ...createDraft,
                          extra_sections: [{ ...achievementSection, bullets: [...achievementSection.bullets, ""] }],
                        });
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${theme.accentBtn}`}
                    >
                      <Plus className="mr-1 inline h-3.5 w-3.5" /> Add Achievement
                    </button>
                  </div>
                  <div className="space-y-2">
                    {(createDraft.extra_sections?.[0]?.bullets || []).length === 0 && (
                      <p className="text-xs text-slate-500">Optional — add awards, recognition, or key accomplishments.</p>
                    )}
                    {(createDraft.extra_sections?.[0]?.bullets || []).map((achievement, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input
                          value={achievement}
                          onChange={(event) => {
                            const section = createDraft.extra_sections?.[0] ?? { title: "Achievements", bullets: [] };
                            const bullets = [...section.bullets];
                            bullets[index] = event.target.value;
                            updateCreateDraft({ ...createDraft, extra_sections: [{ ...section, bullets }] });
                          }}
                          placeholder="Describe an achievement"
                          className={`w-full rounded-xl px-3 py-2 text-sm ${theme.inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const section = createDraft.extra_sections?.[0] ?? { title: "Achievements", bullets: [] };
                            updateCreateDraft({
                              ...createDraft,
                              extra_sections: [{
                                ...section,
                                bullets: section.bullets.filter((_, itemIndex) => itemIndex !== index),
                              }],
                            });
                          }}
                          aria-label="Remove achievement"
                          className="rounded-lg p-2 text-red-500 hover:bg-red-500/10"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="mb-6">
                  <div className="mb-3 flex items-center justify-between border-b border-slate-400/50 pb-2">
                    <h3 className="text-base font-bold">Professional Experience</h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateCreateDraft({
                          ...createDraft,
                          experience: [...createDraft.experience, {
                            source_id: "",
                            company: "",
                            title: "",
                            location: "",
                            start_date: "",
                            end_date: "",
                            bullets: [],
                          }],
                        })
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${theme.accentBtn}`}
                    >
                      <Plus className="mr-1 inline h-3.5 w-3.5" /> Add Role
                    </button>
                  </div>
                  <div className="space-y-4">
                    {createDraft.experience.map((experience, index) => (
                      <div key={index} className="rounded-xl border border-slate-500/30 p-4">
                        <div className="mb-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              updateCreateDraft({
                                ...createDraft,
                                experience: createDraft.experience.filter((_, itemIndex) => itemIndex !== index),
                              })
                            }
                            className="text-xs font-bold text-red-500 hover:underline"
                          >
                            Remove role
                          </button>
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          {([
                            ["company", "Company", "Company name"],
                                  ["location", "Company location", "e.g. Bengaluru"],
                            ["title", "Job title", "Role title"],
                            ["start_date", "Start date", "e.g. Jan 2022"],
                            ["end_date", "End date", "e.g. Present"],
                          ] as const).map(([key, label, placeholder]) => (
                            <label key={key} className="text-xs font-bold">
                              {label}
                              <input
                                value={experience[key]}
                                onChange={(event) => {
                                  const next = [...createDraft.experience];
                                  next[index] = { ...experience, [key]: event.target.value };
                                  updateCreateDraft({ ...createDraft, experience: next });
                                }}
                                placeholder={placeholder}
                                className={`mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal ${theme.inputCls}`}
                              />
                            </label>
                          ))}
                        </div>
                        <div className="mt-4">
                          <LineItemsEditor
                            label="Responsibilities"
                            items={experience.bullets}
                            onChange={(bullets) => {
                              const next = [...createDraft.experience];
                              next[index] = { ...experience, bullets };
                              updateCreateDraft({ ...createDraft, experience: next });
                            }}
                            inputCls={theme.inputCls}
                            accentBtn={theme.tabIdle}
                          />
                        </div>
                      </div>
                    ))}
                    {createDraft.experience.length === 0 && (
                      <p className="text-xs text-slate-500">Add one entry for each job title or role.</p>
                    )}
                  </div>
                </section>

                <section className="mb-6">
                  <h3 className="mb-3 border-b border-slate-400/50 pb-2 text-base font-bold">Technical Skills</h3>
                  <div className="grid gap-4 md:grid-cols-3">
                    {Object.entries(createDraft.skill_categories || {}).map(([category, skills]) => (
                      <LineItemsEditor
                        key={category}
                        label={category}
                        items={skills}
                        onChange={(items) => {
                          const categories = { ...(createDraft.skill_categories || {}), [category]: items };
                          updateCreateDraft({
                            ...createDraft,
                            skill_categories: categories,
                            skills: Object.values(categories).flat(),
                          });
                        }}
                        inputCls={theme.inputCls}
                        accentBtn={theme.tabIdle}
                      />
                    ))}
                  </div>
                </section>

                <section className="mb-6">
                  <div className="mb-3 flex items-center justify-between border-b border-slate-400/50 pb-2">
                    <h3 className="text-base font-bold">Education</h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateCreateDraft({
                          ...createDraft,
                          education: [...createDraft.education, {
                            source_id: "",
                            institution: "",
                            degree: "",
                            field_of_study: "",
                            graduation_date: "",
                            gpa: "",
                          }],
                        })
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${theme.accentBtn}`}
                    >
                      <Plus className="mr-1 inline h-3.5 w-3.5" /> Add Education
                    </button>
                  </div>
                  <div className="space-y-3">
                    {createDraft.education.map((education, index) => (
                      <div key={index} className="rounded-xl border border-slate-500/30 p-4">
                        <div className="mb-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              updateCreateDraft({
                                ...createDraft,
                                education: createDraft.education.filter((_, itemIndex) => itemIndex !== index),
                              })
                            }
                            className="text-xs font-bold text-red-500 hover:underline"
                          >
                            Remove education
                          </button>
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          {([
                            ["institution", "Institution", "School or university"],
                            ["degree", "Degree", "e.g. Bachelor of Technology"],
                            ["field_of_study", "Field of study", "e.g. Computer Science"],
                            ["graduation_date", "Graduation date", "e.g. May 2022"],
                            ["gpa", "GPA (optional)", "e.g. 7.5/10"],
                          ] as const).map(([key, label, placeholder]) => (
                            <label key={key} className="text-xs font-bold">
                              {label}
                              <input
                                value={education[key]}
                                onChange={(event) => {
                                  const next = [...createDraft.education];
                                  next[index] = { ...education, [key]: event.target.value };
                                  updateCreateDraft({ ...createDraft, education: next });
                                }}
                                placeholder={placeholder}
                                className={`mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal ${theme.inputCls}`}
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                    {createDraft.education.length === 0 && (
                      <p className="text-xs text-slate-500">Optional — add your education details.</p>
                    )}
                  </div>
                </section>

                <section className="mb-6">
                  <div className="mb-3 flex items-center justify-between border-b border-slate-400/50 pb-2">
                    <h3 className="text-base font-bold">Projects</h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateCreateDraft({
                          ...createDraft,
                          projects: [...createDraft.projects, {
                            source_type: "resume",
                            source_id: "",
                            name: "",
                            url: "",
                            tech_stack: [],
                            bullets: [],
                          }],
                        })
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${theme.accentBtn}`}
                    >
                      <Plus className="mr-1 inline h-3.5 w-3.5" /> Add Project
                    </button>
                  </div>
                  <div className="space-y-3">
                    {createDraft.projects.map((project, index) => (
                      <div key={index} className="rounded-xl border border-slate-500/30 p-4">
                        <div className="mb-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              updateCreateDraft({
                                ...createDraft,
                                projects: createDraft.projects.filter((_, itemIndex) => itemIndex !== index),
                              })
                            }
                            className="text-xs font-bold text-red-500 hover:underline"
                          >
                            Remove project
                          </button>
                        </div>
                        <div className="mb-3 grid gap-3 md:grid-cols-2">
                          <label className="text-xs font-bold">
                            Project name
                            <input
                              value={project.name}
                              onChange={(event) => {
                                const next = [...createDraft.projects];
                                next[index] = { ...project, name: event.target.value };
                                updateCreateDraft({ ...createDraft, projects: next });
                              }}
                              placeholder="Project name"
                              className={`mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal ${theme.inputCls}`}
                            />
                          </label>
                          <label className="text-xs font-bold">
                            Project URL (optional)
                            <input
                              value={project.url}
                              onChange={(event) => {
                                const next = [...createDraft.projects];
                                next[index] = { ...project, url: event.target.value };
                                updateCreateDraft({ ...createDraft, projects: next });
                              }}
                              placeholder="https://..."
                              className={`mt-1 w-full rounded-xl px-3 py-2 text-sm font-normal ${theme.inputCls}`}
                            />
                          </label>
                        </div>
                        <LineItemsEditor
                          label="Project details"
                          items={project.bullets}
                          onChange={(bullets) => {
                            const next = [...createDraft.projects];
                            next[index] = { ...project, bullets };
                            updateCreateDraft({ ...createDraft, projects: next });
                          }}
                          inputCls={theme.inputCls}
                          accentBtn={theme.tabIdle}
                        />
                      </div>
                    ))}
                    {createDraft.projects.length === 0 && (
                      <p className="text-xs text-slate-500">Optional — add projects you want included.</p>
                    )}
                  </div>
                </section>

                <button
                  type="button"
                  onClick={handleCreateResume}
                  disabled={Boolean(loadingMsg) || !createDraft.contact.full_name.trim()}
                  className={`rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50 ${theme.accentBtn}`}
                >
                  Create Resume
                </button>
              </div>

              {createdResume && (
                <div className="mx-auto max-w-4xl rounded-2xl border-2 border-slate-900 bg-white p-8 text-slate-900 shadow-lg">
                  <div className="mb-5 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadCreatedResume("pdf")}
                        className={`rounded-xl px-4 py-2 text-xs font-bold ${theme.accentBtn}`}
                      >
                        Download PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadCreatedResume("docx")}
                        className={`rounded-xl px-4 py-2 text-xs font-bold ${theme.tabIdle}`}
                      >
                        Download DOCX
                      </button>
                  </div>
                  <header className="mb-6 text-center">
                    <h3 className="text-2xl font-bold uppercase tracking-wide">
                      {createdResume.contact.full_name || "New Resume"}
                    </h3>
                    {createdResume.contact.headline && (
                      <p className="mt-1 text-sm italic">{createdResume.contact.headline}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-600">
                      {[
                        createdResume.contact.email,
                        createdResume.contact.linkedin,
                        createdResume.contact.github,
                        createdResume.contact.phone,
                        createdResume.contact.location,
                        createdResume.contact.website,
                      ].filter(Boolean).join(" | ")}
                    </p>
                  </header>
                  {createdResume.summary && (
                    <section className="mb-4">
                      <h4 className="border-b border-slate-400/50 pb-1 text-sm font-bold">Summary</h4>
                      <p className="mt-2 text-sm">{createdResume.summary}</p>
                    </section>
                  )}
                  {(createdResume.extra_sections?.[0]?.bullets || []).length > 0 && (
                    <section className="mb-4">
                      <h4 className="border-b border-slate-400/50 pb-1 text-sm font-bold">Achievements</h4>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                        {createdResume.extra_sections?.[0]?.bullets.map((item, index) => <li key={index}>{item}</li>)}
                      </ul>
                    </section>
                  )}
                  {createdResume.experience.length > 0 && (
                    <section className="mb-4">
                      <h4 className="border-b border-slate-400/50 pb-1 text-sm font-bold">Professional Experience</h4>
                      <div className="mt-2 space-y-3">
                        {createdResume.experience.map((item, index) => (
                          <div key={index} className="text-sm">
                            <p className="font-bold">{item.company}{item.location ? `, ${item.location}` : ""}</p>
                            <p className="italic">
                              {item.title}
                              {item.start_date || item.end_date ? ` (${[item.start_date, item.end_date].filter(Boolean).join(" – ")})` : ""}
                            </p>
                            <ul className="mt-1 list-disc space-y-1 pl-5">
                              {item.bullets.map((bullet, bulletIndex) => <li key={bulletIndex}>{bullet}</li>)}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                  {Object.values(createdResume.skill_categories || {}).some((items) => items.length > 0) && (
                    <section className="mb-4">
                      <h4 className="border-b border-slate-400/50 pb-1 text-sm font-bold">Technical Skills</h4>
                      <div className="mt-2 space-y-1 text-sm">
                        {Object.entries(createdResume.skill_categories || {}).map(([category, items]) =>
                          items.length > 0 ? <p key={category}><strong>{category}:</strong> {items.join(", ")}</p> : null
                        )}
                      </div>
                    </section>
                  )}
                  {createdResume.education.length > 0 && (
                    <section className="mb-4">
                      <h4 className="border-b border-slate-400/50 pb-1 text-sm font-bold">Education</h4>
                      <div className="mt-2 space-y-2 text-sm">
                        {createdResume.education.map((item, index) => (
                          <p key={index}>
                            <strong>{item.degree}{item.field_of_study ? `: ${item.field_of_study}` : ""}</strong>
                            {item.graduation_date ? ` | ${item.graduation_date}` : ""}
                            <br />{item.institution}{item.gpa ? ` | GPA: ${item.gpa}` : ""}
                          </p>
                        ))}
                      </div>
                    </section>
                  )}
                  {createdResume.projects.length > 0 && (
                    <section>
                      <h4 className="border-b border-slate-400/50 pb-1 text-sm font-bold">Projects</h4>
                      <ul className="mt-2 list-disc space-y-2 pl-5 text-sm">
                        {createdResume.projects.map((item, index) => (
                          <li key={index}>
                            <strong>{item.name}:</strong> {item.bullets.join(" ")}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
          {tab === 6 && (
            <div className={`p-6 ${theme.cardBg}`}>
              <h2 className="mb-2 text-lg font-bold">Evidence Explorer</h2>
              {!evidenceGraph?.evidence?.length ? (
                <p className={`text-sm ${theme.textMuted}`}>
                  Run an analysis to build the evidence graph.
                </p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {evidenceGraph.evidence.map((item) => (
                    <div key={item.evidence_id} className="rounded-xl border border-slate-500/30 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{item.claim_text}</span>
                        <span className="rounded-full bg-violet-500/15 px-2 py-1 text-xs font-bold text-violet-500">
                          {Math.round(item.confidence * 100)}%
                        </span>
                      </div>
                      <p className={`mt-1 text-xs ${theme.textMuted}`}>
                        {item.category.replace(/_/g, " ")} • {item.source_type}: {item.source_id}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {tab === 7 && (
            <div className={`p-6 ${theme.cardBg}`}>
              <h2 className="mb-4 text-lg font-bold">Resume Versions</h2>
              {!resumeVersions.length ? (
                <p className={`text-sm ${theme.textMuted}`}>
                  Resume versions will appear after analysis and tailoring.
                </p>
              ) : (
                <div className="space-y-3">
                  {resumeVersions.map((version) => (
                    <div key={version.version_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-500/30 p-4">
                      <div>
                        <p className="text-sm font-bold">{version.name}</p>
                        <p className={`text-xs ${theme.textMuted}`}>
                          {version.kind} • ATS {version.ats_score ?? "—"}
                        </p>
                      </div>
                      {version.kind !== "original" && (
                        <button
                          type="button"
                          onClick={() => handleRestoreVersion(version.version_id)}
                          className={`rounded-xl px-3 py-2 text-xs font-bold ${theme.tabIdle}`}
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {tab === 8 && (
            <div className={`p-6 ${theme.cardBg}`}>
              <h2 className="mb-4 text-lg font-bold">Career Gap Analysis</h2>
              {!careerGaps ? (
                <p className={`text-sm ${theme.textMuted}`}>Run an analysis to compare your evidence against the target role.</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-emerald-500/30 p-4">
                    <h3 className="mb-2 text-sm font-bold text-emerald-500">Strong evidence</h3>
                    {careerGaps.strong_evidence.map((gap) => (
                      <div key={gap.skill} className="mb-2 text-sm">
                        <p className="font-bold">{gap.skill}</p>
                        <p className={theme.textMuted}>{gap.recommendation}</p>
                      </div>
                    ))}
                  </div>
                  <div className="rounded-xl border border-amber-500/30 p-4">
                    <h3 className="mb-2 text-sm font-bold text-amber-500">Partial evidence</h3>
                    {careerGaps.partial_evidence.map((gap) => (
                      <div key={gap.skill} className="mb-2 text-sm">
                        <p className="font-bold">{gap.skill}</p>
                        <p className={theme.textMuted}>{gap.recommendation}</p>
                        {gap.evidence_sources.length > 0 && (
                          <p className="mt-1 text-xs">Sources: {gap.evidence_sources.join(", ")}</p>
                        )}
                      </div>
                    ))}
                    {careerGaps.partial_evidence.length === 0 && (
                      <p className={`text-sm ${theme.textMuted}`}>No GitHub-only evidence detected.</p>
                    )}
                  </div>
                  <div className="rounded-xl border border-red-500/30 p-4 md:col-span-2">
                    <h3 className="mb-2 text-sm font-bold text-red-500">Missing evidence</h3>
                    <div className="flex flex-wrap gap-2">
                      {careerGaps.missing_evidence.map((gap) => (
                        <div key={gap.skill} className="max-w-xs rounded-xl bg-red-500/10 px-3 py-2">
                          <p className="text-xs font-bold">{gap.skill}</p>
                          <p className={`mt-1 text-[11px] ${theme.textMuted}`}>{gap.recommendation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          {tab === 9 && (
            <div className="space-y-6">
              {!careerRecommendations ? (
                <div className={`p-6 ${theme.cardBg}`}>
                  <p className={`text-sm ${theme.textMuted}`}>Run an analysis to generate project and learning recommendations.</p>
                </div>
              ) : (
                <>
                  <div className={`p-6 ${theme.cardBg}`}>
                    <h2 className="mb-4 text-lg font-bold">Practical Project Recommendations</h2>
                    <div className="grid gap-3 md:grid-cols-2">
                      {careerRecommendations.projects.map((project) => (
                        <div key={project.title} className="rounded-xl border border-slate-500/30 p-4">
                          <p className="text-sm font-bold">{project.title}</p>
                          <p className={`mt-1 text-xs ${theme.textMuted}`}>{project.problem_statement}</p>
                          <p className="mt-2 text-xs"><strong>Architecture:</strong> {project.architecture.join(" • ")}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className={`p-6 ${theme.cardBg}`}>
                    <h2 className="mb-4 text-lg font-bold">Learning Recommendations</h2>
                    {careerRecommendations.learning.map((learning) => (
                      <div key={learning.topic} className="mb-3 rounded-xl border border-slate-500/30 p-4">
                        <p className="text-sm font-bold">{learning.topic}</p>
                        <p className={`mt-1 text-xs ${theme.textMuted}`}>{learning.objectives.join(" • ")}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {tab === 10 && (
            <div className={`p-6 ${theme.cardBg}`}>
              <h2 className="mb-4 text-lg font-bold">Interview Preparation</h2>
              {!jobData ? (
                <p className={`text-sm ${theme.textMuted}`}>Run an analysis first.</p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-3">
                    {interviewQuestions.map((question, index) => (
                      <button
                        key={`${question.category}-${index}`}
                        type="button"
                        onClick={() => {
                          setSelectedInterviewQuestion(question.question);
                          setInterviewEvaluation(null);
                        }}
                        className={`w-full rounded-xl border p-4 text-left ${
                          selectedInterviewQuestion === question.question
                            ? "border-violet-500 bg-violet-500/10"
                            : "border-slate-500/30"
                        }`}
                      >
                        <p className="text-xs font-bold uppercase text-violet-500">{question.category}</p>
                        <p className="mt-1 text-sm">{question.question}</p>
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">Your answer</label>
                    <textarea
                      rows={8}
                      value={interviewAnswer}
                      onChange={(event) => setInterviewAnswer(event.target.value)}
                      className={`w-full rounded-xl p-3 text-sm ${theme.inputCls}`}
                    />
                    <button
                      type="button"
                      onClick={handleEvaluateInterviewAnswer}
                      className={`mt-3 rounded-xl px-4 py-2 text-xs font-bold ${theme.accentBtn}`}
                    >
                      Evaluate Answer
                    </button>
                    {interviewEvaluation && (
                      <div className="mt-3 space-y-3 rounded-xl border border-emerald-500/30 p-4 text-sm">
                        <p className="font-bold">{interviewEvaluation.feedback}</p>
                        {interviewEvaluation.explanation && (
                          <p className={theme.textMuted}>{interviewEvaluation.explanation}</p>
                        )}
                        {interviewEvaluation.missing_details.length > 0 && (
                          <div>
                            <p className="text-xs font-bold uppercase text-amber-500">Missing details</p>
                            <ul className="mt-1 list-disc pl-5">
                              {interviewEvaluation.missing_details.map((detail) => (
                                <li key={detail}>{detail}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {interviewEvaluation.suggested_answer && (
                          <div className="rounded-xl bg-violet-500/10 p-3">
                            <p className="mb-1 text-xs font-bold uppercase text-violet-500">How to say it</p>
                            <p>{interviewEvaluation.suggested_answer}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
          {tab === 11 && (
            <div className={`p-6 ${theme.cardBg}`}>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">AI Career Assistant</h2>
                  <p className={`mt-1 text-sm ${theme.textMuted}`}>
                    Ask about this resume, target job, career gaps, interview answers, ATS evidence, or resume improvements.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setChatMessages([]);
                    setAssistantIntent("");
                  }}
                  disabled={chatMessages.length === 0 || isChatSending}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40 ${theme.tabIdle}`}
                  aria-label="Clear career assistant chat"
                  title={isChatSending ? "Wait for the current reply before clearing" : "Clear chat"}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear chat
                </button>
              </div>
              {!jobData ? (
                <p className={`text-sm ${theme.textMuted}`}>Run a resume and job analysis first.</p>
              ) : (
                <>
                  <div className="mb-4 h-[420px] space-y-3 overflow-y-auto rounded-xl border border-slate-500/30 p-4">
                    {chatMessages.length === 0 ? (
                      <div className="mx-auto mt-16 max-w-md text-center">
                        <Sparkles className="mx-auto mb-3 h-8 w-8 text-violet-500" />
                        <p className="text-sm font-bold">Your evidence-grounded career chat</p>
                        <p className={`mt-1 text-xs ${theme.textMuted}`}>
                          I can answer resume and job questions without inventing candidate experience.
                        </p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                          {[
                            "Analyze my career gaps",
                            "How should I improve my resume?",
                            "Prepare interview questions",
                            "Explain my strongest evidence",
                          ].map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => {
                                setAssistantIntent(prompt);
                              }}
                              className={`rounded-full px-3 py-1.5 text-xs font-bold ${theme.tabIdle}`}
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      chatMessages.map((message, index) => (
                        <div
                          key={index}
                          className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm ${
                              message.role === "user"
                                ? "bg-violet-600 text-white"
                                : "border border-slate-500/30 bg-slate-500/10"
                            }`}
                          >
                            {message.role === "user" || !message.response ? (
                              <p className="whitespace-pre-wrap">{message.text}</p>
                            ) : (
                              <div className="space-y-4">
                                <p className="whitespace-pre-wrap font-medium">{message.response.reply}</p>
                                {message.response.sections.length > 0 && (
                                  <div className="space-y-3">
                                    {message.response.sections.map((section, sectionIndex) => (
                                      <section key={`${section.title}-${sectionIndex}`} className="rounded-xl border border-slate-500/20 p-3">
                                        <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-violet-500">{section.title}</h3>
                                        <p className="whitespace-pre-wrap">{section.content}</p>
                                      </section>
                                    ))}
                                  </div>
                                )}
                                {message.response.action_steps.length > 0 && (
                                  <section>
                                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-violet-500">Next steps</h3>
                                    <ol className="list-decimal space-y-1 pl-5">
                                      {message.response.action_steps.map((step, stepIndex) => (
                                        <li key={`${stepIndex}-${step}`}>{step}</li>
                                      ))}
                                    </ol>
                                  </section>
                                )}
                                {message.response.roadmap.length > 0 && (
                                  <section>
                                    <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-violet-500">Roadmap</h3>
                                    <div className="space-y-2">
                                      {message.response.roadmap.map((phase, phaseIndex) => (
                                        <div key={`${phase.phase}-${phaseIndex}`} className="rounded-xl border border-violet-500/20 p-3">
                                          <h4 className="font-bold">{phaseIndex + 1}. {phase.phase}</h4>
                                          <p className={`mt-1 ${theme.textMuted}`}>{phase.goal}</p>
                                          {phase.tasks.length > 0 && (
                                            <ul className="mt-2 list-disc space-y-1 pl-5">
                                              {phase.tasks.map((task, taskIndex) => (
                                                <li key={`${taskIndex}-${task}`}>{task}</li>
                                              ))}
                                            </ul>
                                          )}
                                          {phase.deliverable && (
                                            <p className="mt-2 text-xs"><strong>Deliverable:</strong> {phase.deliverable}</p>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </section>
                                )}
                                {message.response.caveat && (
                                  <p className={`border-l-2 border-amber-500 pl-3 text-xs ${theme.textMuted}`}>
                                    {message.response.caveat}
                                  </p>
                                )}
                                {message.response.grounded_sources.length > 0 && (
                                  <p className={`text-[11px] ${theme.textMuted}`}>
                                    Evidence: {message.response.grounded_sources.join(", ")}
                                  </p>
                                )}
                              </div>
                            )}
                            {message.response?.suggestions && message.response.suggestions.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {message.response.suggestions.map((suggestion) => (
                                  <button
                                    key={suggestion}
                                    type="button"
                                    onClick={() => setAssistantIntent(suggestion)}
                                    className="rounded-full border border-violet-500/40 px-2.5 py-1 text-xs font-bold hover:bg-violet-500/10"
                                  >
                                    {suggestion}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="flex gap-3">
                    <input
                      value={assistantIntent}
                      onChange={(event) => setAssistantIntent(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          void handleSendChat();
                        }
                      }}
                      placeholder="Ask a question about this resume or target job..."
                      className={`flex-1 rounded-xl px-3 py-3 text-sm ${theme.inputCls}`}
                    />
                    <button
                      type="button"
                      onClick={handleSendChat}
                      disabled={!assistantIntent.trim() || Boolean(loadingMsg)}
                      className={`rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50 ${theme.accentBtn}`}
                    >
                      Send
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
    {authModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 px-4 backdrop-blur-sm">
        <div className={`w-full max-w-md p-6 ${theme.cardBg}`}>
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold">{authMode === "login" ? "Welcome back" : "Create your account"}</h2>
              <p className={`mt-1 text-sm ${theme.textMuted}`}>Sign in to save resumes, run analysis, and protect your career data.</p>
            </div>
            <button type="button" onClick={() => setAuthModalOpen(false)} className="rounded-lg p-2 hover:bg-slate-500/15" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authOtpPurpose ? (
              <>
                <div className="rounded-xl border-2 border-violet-500/50 bg-violet-500/10 p-3 text-sm">
                  Enter the 4-digit code sent to <strong>{authOtpIdentifier}</strong>.
                </div>
                <label className="block text-xs font-bold">
                  4-digit verification code
                  <input
                    value={authOtp}
                    onChange={(event) => setAuthOtp(event.target.value.replace(/\D/g, "").slice(0, 4))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{4}"
                    required
                    className={`mt-1 w-full rounded-xl px-3 py-3 text-center text-xl tracking-[0.5em] ${theme.inputCls}`}
                  />
                </label>
              </>
            ) : (
              <>
                {authMode === "signup" && (
                  <label className="block text-xs font-bold">
                    Full name
                    <input value={authFullName} onChange={(event) => setAuthFullName(event.target.value)} required minLength={2}
                      className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                  </label>
                )}
                <label className="block text-xs font-bold">
                  Email address
                  <input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)}
                    placeholder="you@gmail.com"
                    className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                </label>
                {authMode === "signup" && (
                  <label className="block text-xs font-bold">
                    Phone number
                    <input type="tel" value={authPhone} onChange={(event) => setAuthPhone(event.target.value)}
                      placeholder="+91 98765 43210"
                      className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                  </label>
                )}
                {authMode === "login" && (
                  <label className="block text-xs font-bold">
                    Phone number (alternative)
                    <input type="tel" value={authPhone} onChange={(event) => setAuthPhone(event.target.value)}
                      placeholder="+91 98765 43210"
                      className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                  </label>
                )}
                {authMode === "signup" && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-bold">
                      Location / place
                      <input value={authLocation} onChange={(event) => setAuthLocation(event.target.value)} placeholder="City, Country"
                        className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                    </label>
                    <label className="block text-xs font-bold">
                      Age
                      <input type="number" min={13} max={120} value={authAge} onChange={(event) => setAuthAge(event.target.value)}
                        className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                    </label>
                  </div>
                )}
                {authMode === "signup" && (
                  <label className="block text-xs font-bold">
                    Current study / education
                    <input value={authEducation} onChange={(event) => setAuthEducation(event.target.value)} placeholder="B.Tech CSE, 3rd year"
                      className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                  </label>
                )}
                <label className="block text-xs font-bold">
                  Password
                  <input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required minLength={12}
                    className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                </label>
                {authMode === "signup" && (
                  <label className="block text-xs font-bold">
                    Confirm password
                    <input type="password" value={authConfirmPassword} onChange={(event) => setAuthConfirmPassword(event.target.value)} required minLength={12}
                      className={`mt-1 w-full rounded-xl px-3 py-2.5 text-sm ${theme.inputCls}`} />
                  </label>
                )}
              </>
            )}
            {authError && <p className="rounded-xl border border-red-500 bg-red-500/10 px-3 py-2 text-sm font-bold text-red-500">{authError}</p>}
            <button type="submit" disabled={authSubmitting} className={`w-full rounded-xl px-4 py-3 text-sm font-bold disabled:opacity-50 ${theme.accentBtn}`}>
              {authSubmitting
                ? "Please wait..."
                : authOtpPurpose
                  ? "Verify 4-digit code"
                  : authMode === "login"
                    ? "Login with OTP"
                    : "Create account"}
            </button>
          </form>
          {!authOtpPurpose && (
            <button type="button" onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setAuthError(""); }}
              className="mt-4 w-full text-center text-sm font-bold text-violet-600 hover:underline">
              {authMode === "login" ? "New here? Create an account" : "Already have an account? Login"}
            </button>
          )}
        </div>
      </div>
    )}
    </>
  );
}

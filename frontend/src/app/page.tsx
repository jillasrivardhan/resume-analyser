"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Github,
  History,
  ImageIcon,
  Loader2,
  MessageSquare,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  createResume,
  deleteJob,
  downloadCreatedResume,
  downloadExport,
  getGitHubOAuthUrl,
  getJobStatus,
  getJobEvidence,
  getCareerGaps,
  getCareerRecommendations,
  getInterview,
  evaluateInterviewAnswer,
  sendCareerChat,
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
  startAnalysis,
  startTailor,
  uploadResume,
  validateGitHubUsername,
} from "@/lib/api";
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
} from "@/lib/types";
import { ATSScorePanel } from "@/components/ATSScorePanel";
import { AISettingsView } from "@/components/AISettingsView";
import { AuthModal } from "@/components/AuthModal";
import { CreateResumeView } from "@/components/CreateResumeView";
import { DashboardView } from "@/components/DashboardView";
import { Header } from "@/components/Header";
import { Sidebar, TabId } from "@/components/Sidebar";
import { Badge, EmptyState, SectionHeading } from "@/components/ui";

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
    section_order: [
      "summary",
      "extra:Achievements",
      "experience",
      "skills",
      "education",
      "projects",
    ],
    structure_mode: "sai",
  };
}

export default function HomePage() {
  const [darkMode, setDarkMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tab, setTab] = useState<TabId>(0);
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
  const [jobToDelete, setJobToDelete] = useState<string | null>(null);

  const [jobData, setJobData] = useState<JobStatusResponse | null>(null);
  const [draftResume, setDraftResume] = useState<ResumeSchema | null>(null);
  const [history, setHistory] = useState<JobHistoryItem[]>([]);
  const [evidenceGraph, setEvidenceGraph] = useState<EvidenceGraphResponse | null>(null);
  const [resumeVersions, setResumeVersions] = useState<ResumeVersionItem[]>([]);
  const [careerGaps, setCareerGaps] = useState<CareerGapResponse | null>(null);
  const [careerRecommendations, setCareerRecommendations] =
    useState<CareerRecommendationsResponse | null>(null);
  const [interviewQuestions, setInterviewQuestions] = useState<InterviewQuestion[]>([]);
  const [personalizedInterview, setPersonalizedInterview] = useState(false);
  const [selectedInterviewQuestion, setSelectedInterviewQuestion] = useState("");
  const [interviewAnswer, setInterviewAnswer] = useState("");
  const [interviewEvaluation, setInterviewEvaluation] =
    useState<InterviewEvaluationResult | null>(null);
  const [assistantIntent, setAssistantIntent] = useState("");
  const [chatMessages, setChatMessages] = useState<CareerChatMessage[]>([]);
  const [isChatSending, setIsChatSending] = useState(false);

  const [selectedRepos, setSelectedRepos] = useState<string[]>([]);
  const [confirmedSkills, setConfirmedSkills] = useState<string[]>([]);
  const [preserveOriginalProjects, setPreserveOriginalProjects] = useState(false);

  // Sync theme preference with <html> dark class and localStorage
  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setDarkMode(isDark);
  }, []);

  function toggleDarkMode() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("rf_theme", next ? "dark" : "light");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }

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
      setGithubUsername(gh);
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
      if (Array.isArray(savedGithub)) {
        setGithubUsernameSuggestions(savedGithub.filter((v) => typeof v === "string"));
      }
      const savedRoles = JSON.parse(localStorage.getItem("rf_role_suggestions") || "[]");
      if (Array.isArray(savedRoles)) {
        setTargetRoleSuggestions(savedRoles.filter((v) => typeof v === "string"));
      }
    } catch {
      setGithubUsernameSuggestions([]);
      setTargetRoleSuggestions([]);
    }
  }, []);

  useEffect(() => {
    if (!jobData?.job_id) return;
    if (tab === 8) {
      getCareerGaps(jobData.job_id)
        .then(setCareerGaps)
        .catch(() => setCareerGaps(null));
    } else if (tab === 9) {
      getCareerRecommendations(jobData.job_id)
        .then(setCareerRecommendations)
        .catch(() => setCareerRecommendations(null));
    } else if (tab === 10) {
      getInterview(jobData.job_id, personalizedInterview)
        .then((session) => {
          setInterviewQuestions(session.questions);
          setSelectedInterviewQuestion(session.questions[0]?.question || "");
        })
        .catch(() => setInterviewQuestions([]));
    }
  }, [tab, jobData?.job_id, personalizedInterview]);

  function showToast(msg: string) {
    setSaveToast(msg);
    setTimeout(() => setSaveToast(null), 3000);
  }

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
    if (
      authMode === "signup" &&
      authAge &&
      (!/^\d+$/.test(authAge) || Number(authAge) < 13 || Number(authAge) > 120)
    ) {
      setAuthError("Enter a valid age.");
      return;
    }
    setAuthSubmitting(true);
    try {
      const identifier = authEmail.trim() || authPhone.trim();
      const result =
        authMode === "login"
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
      if ("user" in result) {
        setAuthUser(result.user);
        setAuthModalOpen(false);
        setAuthOtpPurpose(null);
        setAuthOtp("");
        setAuthPassword("");
        setAuthConfirmPassword("");
        await refreshHistory();
        showToast(authMode === "login" ? "Signed in successfully." : "Account created successfully.");
      } else {
        setAuthOtpPurpose(result.purpose);
        setAuthOtpIdentifier(identifier);
        setAuthOtp("");
        setAuthPassword("");
        setAuthConfirmPassword("");
      }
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
    setDraftResume(null);
    setHistory([]);
    setEvidenceGraph(null);
    setResumeVersions([]);
    setTab(0);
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

  function requestDeleteHistory(e: React.MouseEvent, jobId: string) {
    e.stopPropagation();
    setJobToDelete(jobId);
  }

  async function confirmDeleteHistory() {
    if (!jobToDelete) return;
    const jobId = jobToDelete;
    setJobToDelete(null);
    try {
      await deleteJob(jobId);
      if (jobData?.job_id === jobId) {
        setJobData(null);
        setDraftResume(null);
        setEvidenceGraph(null);
        setResumeVersions([]);
        setTab(0);
      }
      await refreshHistory();
      showToast("Saved session deleted.");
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
      setErrorMsg("File is larger than the 10 MB limit.");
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
        ...githubUsernameSuggestions.filter((v) => v.toLowerCase() !== cleanGh.toLowerCase()),
      ].slice(0, 8);
      setGithubUsernameSuggestions(nextGithubSuggestions);
      localStorage.setItem("rf_github_suggestions", JSON.stringify(nextGithubSuggestions));
      if (targetRole.trim()) {
        const nextRoleSuggestions = [
          targetRole.trim(),
          ...targetRoleSuggestions.filter(
            (v) => v.toLowerCase() !== targetRole.trim().toLowerCase()
          ),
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

      setLoadingMsg("Analyzing resume ATS alignment & GitHub repositories...");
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
      setLoadingMsg("Generating your tailored ATS-friendly resume...");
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
      showToast("Your new resume is ready to download.");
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
    const exists = draftResume.skills.some((s) => s.trim().toLowerCase() === normalizedKeyword);
    const updatedSkills = exists ? draftResume.skills : [...draftResume.skills, keyword.trim()];
    const updatedCats = { ...(draftResume.skill_categories || {}) };
    if (Object.keys(updatedCats).length > 0) {
      const catName = "Additional Verified Skills";
      const categorySkills = updatedCats[catName] || [];
      if (!categorySkills.some((s) => s.trim().toLowerCase() === normalizedKeyword)) {
        updatedCats[catName] = [...categorySkills, keyword.trim()];
      }
    }
    if (exists && JSON.stringify(updatedCats) === JSON.stringify(draftResume.skill_categories || {})) {
      return;
    }
    const updatedResume: ResumeSchema = {
      ...draftResume,
      skills: updatedSkills,
      skill_categories: updatedCats,
    };
    setDraftResume(updatedResume);
    try {
      setLoadingMsg(`Adding "${keyword}" & recalculating ATS score...`);
      const res = await saveTailoredResume(jobData.job_id, updatedResume);
      setJobData({
        ...jobData,
        tailored_resume: res.tailored_resume,
        after_ats_analysis: res.after_ats_analysis,
      });
      setDraftResume(res.tailored_resume);
      setLoadingMsg(null);
      showToast(`Added "${keyword}" & updated ATS score.`);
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
      setLoadingMsg("Saving edits & recalculating ATS score...");
      const res = await saveTailoredResume(jobData.job_id, draftResume);
      setJobData({
        ...jobData,
        tailored_resume: res.tailored_resume,
        after_ats_analysis: res.after_ats_analysis,
      });
      setDraftResume(res.tailored_resume);
      setEditMode(false);
      setLoadingMsg(null);
      showToast("Saved & ATS score updated.");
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
      showToast("Resume version restored.");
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
      const response = await sendCareerChat(jobData.job_id, message);
      setChatMessages((messages) => [
        ...messages,
        { role: "assistant", text: response.reply, response },
      ]);
    } catch (err) {
      setChatMessages((messages) => [
        ...messages,
        {
          role: "assistant",
          text: err instanceof Error ? err.message : "I could not answer that question.",
        },
      ]);
    } finally {
      setIsChatSending(false);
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
        selectedInterviewQuestion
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
      <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text-primary)]">
        <Sidebar
          tab={tab}
          onSelectTab={setTab}
          collapsed={sidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          onNewTask={startNewTask}
          workspaceQuery={workspaceQuery}
          onWorkspaceQueryChange={setWorkspaceQuery}
          history={history}
          activeJobId={jobData?.job_id ?? null}
          onSelectHistory={loadHistoryJob}
          onDeleteHistory={requestDeleteHistory}
          authUser={authUser}
          onOpenLogin={() => {
            setAuthMode("login");
            setAuthError("");
            setAuthModalOpen(true);
          }}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
            sidebarCollapsed={sidebarCollapsed}
            onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            oauthUrl={oauthUrl}
            authLoading={authLoading}
            authUser={authUser}
            onOpenLogin={() => {
              setAuthMode("login");
              setAuthError("");
              setAuthModalOpen(true);
            }}
            onLogout={handleLogout}
          />

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
            {/* Global Feedback Banners */}
            {errorMsg && (
              <div
                role="alert"
                className="rf-fade-in mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="rounded-md p-0.5 opacity-70 hover:opacity-100"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {saveToast && (
              <div
                role="status"
                className="rf-fade-in mb-5 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{saveToast}</span>
              </div>
            )}

            {loadingMsg && (
              <div
                role="status"
                className="rf-fade-in mb-5 flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-medium text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300"
              >
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>{loadingMsg}</span>
              </div>
            )}

            {/* TAB 0: DASHBOARD */}
            {tab === 0 && (
              <DashboardView
                authUser={authUser}
                history={history}
                savedVersionsCount={resumeVersions.length}
                onNavigate={setTab}
                onSelectHistory={loadHistoryJob}
              />
            )}

            {/* TAB 1: UPLOAD & ANALYZE */}
            {tab === 1 && (
              <div className="rf-fade-in space-y-8">
                <SectionHeading
                  title="Upload & Analyze Resume"
                  description="Upload your current resume, link your GitHub username, and paste a target job description for honest ATS alignment analysis."
                />

                <form onSubmit={handleAnalyze} className="grid gap-6 lg:grid-cols-2">
                  {/* Left: Resume & GitHub */}
                  <div className="rf-card flex flex-col gap-5 p-6">
                    <div className="flex items-center gap-2">
                      <Upload className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Your Resume
                      </h3>
                    </div>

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
                      className={`relative rounded-xl border-2 border-dashed p-6 text-center transition ${
                        isDragging
                          ? "border-violet-500 bg-violet-50/70 dark:bg-violet-500/10"
                          : file
                          ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-500/40 dark:bg-emerald-500/5"
                          : "border-slate-300 bg-slate-50/50 hover:border-violet-400 dark:border-slate-700 dark:bg-slate-900/40 dark:hover:border-violet-500/60"
                      }`}
                    >
                      <label className="flex cursor-pointer flex-col items-center justify-center">
                        {imagePreviewUrl ? (
                          <img
                            src={imagePreviewUrl}
                            alt="Uploaded resume preview"
                            className="mb-3 max-h-40 rounded-lg border border-slate-200 object-contain shadow-sm dark:border-slate-700"
                          />
                        ) : file ? (
                          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                            <FileText className="h-6 w-6" />
                          </div>
                        ) : (
                          <div className="mb-3 flex h-12 w-12 items-center justify-center gap-1 rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
                            <Upload className="h-5 w-5" />
                          </div>
                        )}

                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {isDragging
                            ? "Drop your file here"
                            : file
                            ? file.name
                            : "Drag & drop your resume, or browse"}
                        </span>
                        <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {file
                            ? `${(file.size / 1024).toFixed(0)} KB · Click or drop to replace`
                            : "PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP · Max 10 MB"}
                        </span>

                        {!file && (
                          <span className="rf-btn-secondary mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs">
                            <ImageIcon className="h-3.5 w-3.5" />
                            Browse files
                          </span>
                        )}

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
                          className="absolute right-2.5 top-2.5 rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                          title="Remove file"
                          aria-label="Remove uploaded file"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Or paste resume text directly
                      </label>
                      <textarea
                        rows={5}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder="Paste your current resume text here..."
                        className="rf-input w-full p-3 text-sm"
                      />
                    </div>

                    <div className="relative">
                      <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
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
                        placeholder="e.g. octocat"
                        className={`rf-input w-full px-3.5 py-2.5 text-sm ${
                          githubError ? "border-red-500 focus:border-red-500" : ""
                        }`}
                      />
                      {githubUsername.length === 0 && githubUsernameSuggestions.length > 0 && (
                        <div className="rf-card absolute z-20 mt-1.5 w-full p-1.5 shadow-lg">
                          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Recently used
                          </p>
                          {githubUsernameSuggestions.slice(0, 5).map((suggestion) => (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => setGithubUsername(suggestion)}
                              className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700 dark:text-slate-200 dark:hover:bg-violet-500/15 dark:hover:text-violet-300"
                            >
                              @{suggestion}
                            </button>
                          ))}
                        </div>
                      )}
                      {githubError && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>{githubError}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Job Description */}
                  <div className="rf-card flex flex-col p-6">
                    <h3 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Target Job Description
                    </h3>

                    <div className="relative mb-3">
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Target Role Title
                      </label>
                      <input
                        type="text"
                        value={targetRole}
                        onChange={(e) => setTargetRole(e.target.value)}
                        placeholder="e.g. Senior Frontend Engineer"
                        className="rf-input w-full px-3.5 py-2.5 text-sm"
                      />
                      {targetRole.length === 0 && targetRoleSuggestions.length > 0 && (
                        <div className="rf-card absolute z-20 mt-1.5 w-full p-1.5 shadow-lg">
                          {targetRoleSuggestions.slice(0, 5).map((suggestion) => (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => setTargetRole(suggestion)}
                              className="w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-700 dark:text-slate-200 dark:hover:bg-violet-500/15 dark:hover:text-violet-300"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mb-5 flex flex-1 flex-col">
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Job Description <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        rows={11}
                        value={jobDescription}
                        onChange={(e) => setJobDescription(e.target.value)}
                        placeholder="Paste the full job description here..."
                        className="rf-input w-full flex-1 p-3 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={Boolean(loadingMsg)}
                      className="rf-btn-primary inline-flex items-center justify-center gap-2 px-5 py-3 text-sm disabled:opacity-50"
                    >
                      {loadingMsg && <Loader2 className="h-4 w-4 animate-spin" />}
                      <span>Analyze Resume &amp; Match GitHub</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </form>

                {jobData?.ats_analysis && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        Uploaded Resume ATS Result
                      </h3>
                      <button
                        type="button"
                        onClick={() => setTab(2)}
                        className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs"
                      >
                        Proceed to GitHub Projects
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <ATSScorePanel
                      title="Uploaded Resume ATS Score"
                      analysis={jobData.ats_analysis}
                    />
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: GITHUB PROJECTS & TAILOR */}
            {tab === 2 && !jobData?.ats_analysis && (
              <EmptyState
                icon={Github}
                title="No analysis loaded yet"
                description="Upload your resume and run an analysis first to match relevant GitHub repositories and confirm missing skills."
                action={
                  <button
                    type="button"
                    onClick={() => setTab(1)}
                    className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                  >
                    <Upload className="h-4 w-4" />
                    Upload Resume
                  </button>
                }
              />
            )}

            {tab === 2 && jobData?.ats_analysis && (
              <div className="rf-fade-in space-y-6">
                <SectionHeading
                  title="GitHub Projects & Skill Verification"
                  description="Confirm skills you genuinely possess and choose which repositories to include in your tailored resume."
                  action={
                    <button
                      type="button"
                      onClick={handleTailor}
                      disabled={Boolean(loadingMsg)}
                      className="rf-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-50"
                    >
                      {loadingMsg && <Loader2 className="h-4 w-4 animate-spin" />}
                      Generate Tailored Resume
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  }
                />

                <div className="rf-card p-6">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Confirm Missing Skills
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Only select skills you genuinely have. Unchecked items will not be invented.
                      </p>
                    </div>
                    <Badge variant="brand">{confirmedSkills.length} selected</Badge>
                  </div>
                  {jobData.ats_analysis.missing_keywords.length === 0 ? (
                    <p className="text-sm text-emerald-600 dark:text-emerald-400">
                      All extracted keywords are already matched.
                    </p>
                  ) : (
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {jobData.ats_analysis.missing_keywords.map((mk) => {
                        const checked = confirmedSkills.includes(mk.keyword);
                        return (
                          <label
                            key={mk.keyword}
                            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                              checked
                                ? "border-violet-500 bg-violet-50/70 dark:border-violet-500/60 dark:bg-violet-500/10"
                                : "border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSkill(mk.keyword)}
                              className="mt-0.5 accent-violet-600"
                            />
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {mk.keyword}
                              </span>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                                {mk.evidence}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rf-card p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Github className="h-4 w-4" />
                        Matched GitHub Repositories
                      </h3>
                      <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <input
                          type="checkbox"
                          checked={preserveOriginalProjects}
                          onChange={(e) => setPreserveOriginalProjects(e.target.checked)}
                          className="accent-violet-600"
                        />
                        <span>Keep all projects from my original resume as well</span>
                      </label>
                    </div>
                    <Badge variant="neutral">{selectedRepos.length} selected</Badge>
                  </div>

                  {!jobData.matched_projects?.length ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      No GitHub repositories loaded. Enter a GitHub username in Upload Resume to match projects.
                    </p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {jobData.matched_projects.map((repo) => {
                        const checked = selectedRepos.includes(repo.repo_full_name);
                        return (
                          <label
                            key={repo.repo_full_name}
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${
                              checked
                                ? "border-violet-500 bg-violet-50/60 dark:border-violet-500/60 dark:bg-violet-500/10"
                                : "border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRepo(repo.repo_full_name)}
                              className="mt-1 accent-violet-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {repo.name}
                                </span>
                                <Badge variant={repo.relevance_score >= 50 ? "success" : "brand"}>
                                  {repo.relevance_score}% match
                                </Badge>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                {repo.relevance_reason}
                              </p>
                              {repo.html_url && (
                                <a
                                  href={repo.html_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 hover:underline dark:text-violet-400"
                                >
                                  View repository
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: RESUME EDITOR */}
            {tab === 3 && !draftResume && (
              <EmptyState
                icon={Edit3}
                title="No tailored resume yet"
                description="Generate a tailored resume from GitHub Projects, or open a saved session from the sidebar."
                action={
                  <button
                    type="button"
                    onClick={() => setTab(1)}
                    className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                  >
                    <Upload className="h-4 w-4" />
                    Start Analysis
                  </button>
                }
              />
            )}

            {tab === 3 &&
              draftResume &&
              jobData &&
              (() => {
                const missingSource = jobData.tailored_resume ?? draftResume;
                const missingFields: Array<{
                  key: string;
                  label: string;
                  placeholder: string;
                  value: string;
                  onChange: (v: string) => void;
                }> = [];
                if (!missingSource.contact.full_name?.trim()) {
                  missingFields.push({
                    key: "full_name",
                    label: "Full Name",
                    placeholder: "Enter your full name",
                    value: draftResume.contact.full_name,
                    onChange: (v) =>
                      setDraftResume({
                        ...draftResume,
                        contact: { ...draftResume.contact, full_name: v },
                      }),
                  });
                }
                if (!missingSource.contact.email?.trim()) {
                  missingFields.push({
                    key: "email",
                    label: "Email Address",
                    placeholder: "you@example.com",
                    value: draftResume.contact.email,
                    onChange: (v) =>
                      setDraftResume({
                        ...draftResume,
                        contact: { ...draftResume.contact, email: v },
                      }),
                  });
                }
                if (!missingSource.contact.phone?.trim()) {
                  missingFields.push({
                    key: "phone",
                    label: "Phone Number",
                    placeholder: "+91 XXXXXXXXXX",
                    value: draftResume.contact.phone,
                    onChange: (v) =>
                      setDraftResume({
                        ...draftResume,
                        contact: { ...draftResume.contact, phone: v },
                      }),
                  });
                }
                if (!missingSource.contact.location?.trim()) {
                  missingFields.push({
                    key: "location",
                    label: "Location (City, Country)",
                    placeholder: "e.g. Hyderabad, India",
                    value: draftResume.contact.location,
                    onChange: (v) =>
                      setDraftResume({
                        ...draftResume,
                        contact: { ...draftResume.contact, location: v },
                      }),
                  });
                }
                if (!missingSource.contact.linkedin?.trim()) {
                  missingFields.push({
                    key: "linkedin",
                    label: "LinkedIn Profile URL",
                    placeholder: "https://linkedin.com/in/your-profile",
                    value: draftResume.contact.linkedin,
                    onChange: (v) =>
                      setDraftResume({
                        ...draftResume,
                        contact: { ...draftResume.contact, linkedin: v },
                      }),
                  });
                }
                if (!missingSource.contact.github?.trim()) {
                  missingFields.push({
                    key: "github",
                    label: "GitHub Profile URL",
                    placeholder: "https://github.com/your-username",
                    value: draftResume.contact.github,
                    onChange: (v) =>
                      setDraftResume({
                        ...draftResume,
                        contact: { ...draftResume.contact, github: v },
                      }),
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
                  <div className="rf-fade-in space-y-6">
                    <SectionHeading
                      title="Resume Editor"
                      description={
                        draftResume.structure_mode === "deloitte"
                          ? "Default clean ATS template generated from your provided text."
                          : "Structured to preserve your uploaded resume layout."
                      }
                      action={
                        <>
                          <button
                            type="button"
                            onClick={() => downloadExport(jobData.job_id, "pdf")}
                            className="rf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Export PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadExport(jobData.job_id, "docx")}
                            className="rf-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Export DOCX
                          </button>
                        </>
                      }
                    />

                    {missingFields.length > 0 && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 dark:border-amber-500/30 dark:bg-amber-500/10">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                            <div>
                              <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                                Missing resume details
                              </h3>
                              <p className="text-xs text-amber-700 dark:text-amber-300/80">
                                Fill in {missingFields.length} missing detail(s) before exporting.
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleSaveEdits}
                            className="rf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <Save className="h-3.5 w-3.5" />
                            Save Details
                          </button>
                        </div>
                        <div className="grid gap-3 md:grid-cols-2">
                          {missingFields.map((mf) => (
                            <label
                              key={mf.key}
                              className="block text-xs font-medium text-amber-900 dark:text-amber-200"
                            >
                              {mf.label}
                              <input
                                value={mf.value}
                                onChange={(e) => mf.onChange(e.target.value)}
                                placeholder={mf.placeholder}
                                className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Editor Toolbar */}
                    <div className="rf-card flex flex-wrap items-center justify-between gap-3 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditMode((v) => !v)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                            editMode
                              ? "bg-violet-600 text-white"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          }`}
                        >
                          {editMode ? <Eye className="h-3.5 w-3.5" /> : <Edit3 className="h-3.5 w-3.5" />}
                          {editMode ? "Preview Document" : "Edit Content"}
                        </button>
                        {editMode && (
                          <button
                            type="button"
                            onClick={handleSaveEdits}
                            className="rf-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                          >
                            <Save className="h-3.5 w-3.5" />
                            Save &amp; Update ATS
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab(4)}
                        className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs"
                      >
                        <BarChart3 className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                        ATS Score: {jobData.after_ats_analysis?.overall_score ?? "—"}
                      </button>
                    </div>

                    {editMode ? (
                      <div className="rf-card space-y-5 p-6">
                        <div className="grid gap-4 md:grid-cols-2">
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Full Name
                            <input
                              value={draftResume.contact.full_name}
                              onChange={(e) =>
                                setDraftResume({
                                  ...draftResume,
                                  contact: { ...draftResume.contact, full_name: e.target.value },
                                })
                              }
                              className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                            />
                          </label>
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Headline
                            <input
                              value={draftResume.contact.headline || ""}
                              onChange={(e) =>
                                setDraftResume({
                                  ...draftResume,
                                  contact: { ...draftResume.contact, headline: e.target.value },
                                })
                              }
                              placeholder="e.g. Python Developer | Machine Learning"
                              className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                            />
                          </label>
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Email
                            <input
                              value={draftResume.contact.email}
                              onChange={(e) =>
                                setDraftResume({
                                  ...draftResume,
                                  contact: { ...draftResume.contact, email: e.target.value },
                                })
                              }
                              className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                            />
                          </label>
                          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            Phone
                            <input
                              value={draftResume.contact.phone}
                              onChange={(e) =>
                                setDraftResume({
                                  ...draftResume,
                                  contact: { ...draftResume.contact, phone: e.target.value },
                                })
                              }
                              className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                            />
                          </label>
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Professional Summary
                          </label>
                          <textarea
                            rows={4}
                            value={draftResume.summary}
                            onChange={(e) =>
                              setDraftResume({ ...draftResume, summary: e.target.value })
                            }
                            className="rf-input w-full p-3 text-sm"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Skills (comma-separated)
                          </label>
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
                            className="rf-input w-full px-3 py-2 text-sm"
                          />
                        </div>

                        <div className="space-y-4">
                          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Projects
                          </h4>
                          {draftResume.projects.map((proj, pi) => (
                            <div
                              key={pi}
                              className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  value={proj.name}
                                  onChange={(e) => {
                                    const next = [...draftResume.projects];
                                    next[pi] = { ...proj, name: e.target.value };
                                    setDraftResume({ ...draftResume, projects: next });
                                  }}
                                  className="rf-input flex-1 px-3 py-1.5 text-sm font-semibold"
                                />
                                <button
                                  type="button"
                                  onClick={() => removeProjectFromTailored(pi)}
                                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Remove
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
                                className="rf-input w-full p-2.5 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 shadow-sm sm:p-12 dark:border-slate-700">
                        <div className="border-b border-slate-200 pb-5 text-center">
                          <h2 className="font-[family-name:var(--font-manrope)] text-2xl font-bold uppercase tracking-wide text-slate-900">
                            {draftResume.contact.full_name || "Candidate Name"}
                          </h2>
                          {draftResume.contact.headline && (
                            <p className="mt-1 text-sm font-medium text-slate-700">
                              {draftResume.contact.headline}
                            </p>
                          )}
                          <p className="mt-1.5 text-xs text-slate-500">
                            {[
                              draftResume.contact.location,
                              draftResume.contact.phone,
                              draftResume.contact.email,
                            ]
                              .filter(Boolean)
                              .join("  |  ")}
                          </p>
                          {(draftResume.contact.linkedin || draftResume.contact.github) && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {[
                                draftResume.contact.linkedin
                                  ? `LinkedIn: ${draftResume.contact.linkedin}`
                                  : "",
                                draftResume.contact.github
                                  ? `GitHub: ${draftResume.contact.github}`
                                  : "",
                              ]
                                .filter(Boolean)
                                .join("  |  ")}
                            </p>
                          )}
                        </div>

                        {orderedSections.map((sec) => {
                          if (sec === "summary" && draftResume.summary) {
                            return (
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  Professional Summary
                                </h3>
                                <p className="mt-2 text-sm leading-relaxed text-slate-700">
                                  {draftResume.summary}
                                </p>
                              </section>
                            );
                          }
                          if (
                            sec === "skills" &&
                            (Object.keys(draftResume.skill_categories || {}).length > 0 ||
                              draftResume.skills.length > 0)
                          ) {
                            return (
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  Technical Skills
                                </h3>
                                {Object.keys(draftResume.skill_categories || {}).length > 0 ? (
                                  <div className="mt-2 space-y-1 text-sm text-slate-700">
                                    {Object.entries(draftResume.skill_categories || {}).map(
                                      ([cat, items]) => (
                                        <p key={cat}>
                                          <strong className="text-slate-900">{cat}:</strong>{" "}
                                          {items.join(", ")}
                                        </p>
                                      )
                                    )}
                                  </div>
                                ) : (
                                  <p className="mt-2 text-sm text-slate-700">
                                    {draftResume.skills.join(", ")}
                                  </p>
                                )}
                              </section>
                            );
                          }
                          if (sec === "experience" && draftResume.experience.length > 0) {
                            return (
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  Experience
                                </h3>
                                <div className="mt-2.5 space-y-4">
                                  {draftResume.experience.map((exp, i) => (
                                    <div key={i}>
                                      <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-slate-900">
                                        <span>
                                          {exp.title}
                                          {exp.company ? ` | ${exp.company}` : ""}
                                        </span>
                                        <span className="text-xs font-normal text-slate-500">
                                          {[exp.start_date, exp.end_date]
                                            .filter(Boolean)
                                            .join(" – ")}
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
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  Projects
                                </h3>
                                <div className="mt-2.5 space-y-4">
                                  {draftResume.projects.map((proj, i) => (
                                    <div key={i}>
                                      <p className="text-sm text-slate-900">
                                        <strong>{proj.name}</strong>
                                        {proj.tech_stack.length > 0 && (
                                          <span className="italic text-slate-600">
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
                                      {proj.url && (
                                        <p className="mt-1 text-xs text-violet-700">{proj.url}</p>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </section>
                            );
                          }
                          if (sec === "education" && draftResume.education.length > 0) {
                            return (
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  Education
                                </h3>
                                <div className="mt-2 space-y-1.5 text-sm text-slate-700">
                                  {draftResume.education.map((edu, i) => (
                                    <p key={i}>
                                      <strong>{edu.institution}</strong> | {edu.degree}
                                      {edu.field_of_study ? `, ${edu.field_of_study}` : ""}
                                      {edu.graduation_date
                                        ? ` | Expected Graduation: ${edu.graduation_date}`
                                        : ""}
                                    </p>
                                  ))}
                                </div>
                              </section>
                            );
                          }
                          if (sec === "certifications" && draftResume.certifications.length > 0) {
                            return (
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  Certifications
                                </h3>
                                <p className="mt-2 text-sm text-slate-700">
                                  {draftResume.certifications.join(", ")}
                                </p>
                              </section>
                            );
                          }
                          const ex = (draftResume.extra_sections || []).find(
                            (e) => `extra:${e.title}` === sec
                          );
                          if (ex && ex.bullets.length > 0) {
                            return (
                              <section key={sec} className="mt-6">
                                <h3 className="border-b border-slate-300 pb-1 text-xs font-bold uppercase tracking-wider text-slate-900">
                                  {ex.title}
                                </h3>
                                <p className="mt-2 text-sm text-slate-700">
                                  {ex.bullets.join(" • ")}
                                </p>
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

            {/* TAB 4: ATS SCORE */}
            {tab === 4 && !jobData?.after_ats_analysis && (
              <EmptyState
                icon={BarChart3}
                title="No tailored resume ATS score yet"
                description="Generate your tailored resume from GitHub Projects to compare its alignment score against your original resume."
                action={
                  <button
                    type="button"
                    onClick={() => setTab(jobData?.ats_analysis ? 2 : 1)}
                    className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                  >
                    {jobData?.ats_analysis ? "Go to GitHub Projects" : "Upload Resume"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                }
              />
            )}

            {tab === 4 && jobData?.after_ats_analysis && (
              <div className="rf-fade-in">
                <SectionHeading
                  title="ATS Alignment Analysis"
                  description="Compare your tailored resume's keyword coverage, structure, and impact against your target job description."
                />
                <ATSScorePanel
                  title="Tailored Resume Score"
                  analysis={jobData.after_ats_analysis}
                  compareScore={jobData.ats_analysis?.overall_score}
                  onAddConfirmedKeyword={handleAddConfirmedKeywordFromATS}
                />
              </div>
            )}

            {/* TAB 5: CREATE RESUME */}
            {tab === 5 && (
              <CreateResumeView
                createDraft={createDraft}
                createdResume={createdResume}
                loadingMsg={loadingMsg}
                onUpdateDraft={updateCreateDraft}
                onCreate={handleCreateResume}
                onDownload={handleDownloadCreatedResume}
              />
            )}

            {/* TAB 6: EVIDENCE EXPLORER */}
            {tab === 6 && (
              <div className="rf-fade-in">
                <SectionHeading
                  title="Evidence Explorer"
                  description="Trace every resume claim back to its verified source document or GitHub repository."
                />
                {!evidenceGraph?.evidence?.length ? (
                  <EmptyState
                    icon={ShieldCheck}
                    title="No evidence graph yet"
                    description="Run a resume analysis to inspect the verified relationship between your claims and supporting sources."
                    action={
                      <button
                        type="button"
                        onClick={() => setTab(1)}
                        className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                      >
                        <Upload className="h-4 w-4" />
                        Upload &amp; Analyze
                      </button>
                    }
                  />
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {evidenceGraph.evidence.map((item) => {
                      const pct = Math.round(item.confidence * 100);
                      const variant = pct >= 80 ? "success" : pct >= 50 ? "brand" : "warning";
                      return (
                        <div key={item.evidence_id} className="rf-card p-5">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {item.claim_text}
                            </p>
                            <Badge variant={variant}>{pct}%</Badge>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <Badge variant="neutral" className="capitalize">
                              {item.category.replace(/_/g, " ")}
                            </Badge>
                            <span>
                              Source: <strong className="font-medium text-slate-700 dark:text-slate-300">{item.source_type}</strong> ({item.source_id})
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 7: RESUME VERSIONS */}
            {tab === 7 && (
              <div className="rf-fade-in">
                <SectionHeading
                  title="Resume Versions"
                  description="Review saved snapshots from your active analysis session and restore previous tailored versions."
                />
                {!resumeVersions.length ? (
                  <EmptyState
                    icon={History}
                    title="No versions saved yet"
                    description="Resume snapshots are created automatically when you analyze and tailor a resume."
                    action={
                      <button
                        type="button"
                        onClick={() => setTab(1)}
                        className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                      >
                        <Upload className="h-4 w-4" />
                        Upload Resume
                      </button>
                    }
                  />
                ) : (
                  <div className="rf-card divide-y divide-slate-200 overflow-hidden dark:divide-slate-800">
                    {resumeVersions.map((version) => (
                      <div
                        key={version.version_id}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition hover:bg-slate-50/70 dark:hover:bg-slate-900/50"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {version.name}
                            </p>
                            <Badge variant={version.kind === "original" ? "neutral" : "brand"} className="capitalize">
                              {version.kind}
                            </Badge>
                            {version.ats_score !== null && (
                              <Badge variant="success">ATS {version.ats_score}</Badge>
                            )}
                          </div>
                          {version.created_at && (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              Created {new Date(version.created_at).toLocaleString()}
                            </p>
                          )}
                        </div>
                        {version.kind !== "original" && (
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(version.version_id)}
                            className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restore
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 8: CAREER GAP ANALYSIS */}
            {tab === 8 && (
              <div className="rf-fade-in">
                <SectionHeading
                  title="Career Gap Analysis"
                  description="Understand where your verified evidence is strong, partial, or missing relative to your target role."
                />
                {!careerGaps ? (
                  <EmptyState
                    icon={Compass}
                    title="No gap analysis available"
                    description="Run a resume analysis to compare your verified skills and experience against a target job description."
                  />
                ) : (
                  <div className="grid gap-6 md:grid-cols-2">
                    <div className="rf-card border-emerald-200/80 p-6 dark:border-emerald-500/25">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                          Strong Evidence
                        </h3>
                        <Badge variant="success">{careerGaps.strong_evidence.length}</Badge>
                      </div>
                      <div className="space-y-3">
                        {careerGaps.strong_evidence.length === 0 ? (
                          <p className="text-sm text-slate-500 dark:text-slate-400">
                            No strong skill matches identified yet.
                          </p>
                        ) : (
                          careerGaps.strong_evidence.map((gap) => (
                            <div
                              key={gap.skill}
                              className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 dark:border-emerald-500/20 dark:bg-emerald-500/5"
                            >
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {gap.skill}
                              </p>
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                {gap.recommendation}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rf-card border-amber-200/80 p-6 dark:border-amber-500/25">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                          Partial Evidence
                        </h3>
                        <Badge variant="warning">{careerGaps.partial_evidence.length}</Badge>
                      </div>
                      <div className="space-y-3">
                        {careerGaps.partial_evidence.length === 0 ? (
                          <p className="text-sm text-slate-500 dark:text-slate-400">
                            No partial or GitHub-only evidence detected.
                          </p>
                        ) : (
                          careerGaps.partial_evidence.map((gap) => (
                            <div
                              key={gap.skill}
                              className="rounded-xl border border-amber-100 bg-amber-50/50 p-3 dark:border-amber-500/20 dark:bg-amber-500/5"
                            >
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {gap.skill}
                              </p>
                              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                                {gap.recommendation}
                              </p>
                              {gap.evidence_sources.length > 0 && (
                                <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                  Sources: {gap.evidence_sources.join(", ")}
                                </p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rf-card border-red-200/80 p-6 md:col-span-2 dark:border-red-500/25">
                      <div className="mb-4 flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-red-700 dark:text-red-300">
                          Missing Evidence
                        </h3>
                        <Badge variant="error">{careerGaps.missing_evidence.length}</Badge>
                      </div>
                      {careerGaps.missing_evidence.length === 0 ? (
                        <p className="text-sm text-emerald-600 dark:text-emerald-400">
                          No critical evidence gaps detected.
                        </p>
                      ) : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {careerGaps.missing_evidence.map((gap) => (
                            <div
                              key={gap.skill}
                              className="rounded-xl border border-red-100 bg-red-50/50 p-3.5 dark:border-red-500/20 dark:bg-red-500/5"
                            >
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {gap.skill}
                              </p>
                              <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                                {gap.recommendation}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 9: PROJECTS & LEARNING */}
            {tab === 9 && (
              <div className="rf-fade-in space-y-6">
                <SectionHeading
                  title="Projects & Learning Roadmap"
                  description="Practical project ideas and focused learning topics tailored to close your real skill gaps."
                />
                {!careerRecommendations ? (
                  <EmptyState
                    icon={BookOpen}
                    title="No recommendations generated yet"
                    description="Run a resume analysis first to generate targeted project and learning recommendations."
                  />
                ) : (
                  <>
                    <div className="rf-card p-6">
                      <h3 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Recommended Portfolio Projects
                      </h3>
                      <div className="grid gap-4 md:grid-cols-2">
                        {careerRecommendations.projects.map((project) => (
                          <div
                            key={project.title}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {project.title}
                            </p>
                            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {project.problem_statement}
                            </p>
                            {project.architecture.length > 0 && (
                              <p className="mt-3 text-xs text-slate-700 dark:text-slate-300">
                                <strong>Architecture:</strong> {project.architecture.join(" • ")}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rf-card p-6">
                      <h3 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Learning Topics
                      </h3>
                      <div className="space-y-3">
                        {careerRecommendations.learning.map((learning) => (
                          <div
                            key={learning.topic}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {learning.topic}
                            </p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                              {learning.objectives.join(" • ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 10: INTERVIEW PREP */}
            {tab === 10 && (
              <div className="rf-fade-in">
                <SectionHeading
                  title="Interview Preparation"
                  description="Practice grounded technical, behavioral, and project questions with structured answer feedback."
                  action={
                    <button
                      type="button"
                      onClick={() => setPersonalizedInterview((current) => !current)}
                      className={`rf-btn-secondary px-3 py-2 text-xs ${personalizedInterview ? "border-violet-300 text-violet-700" : ""}`}
                    >
                      {personalizedInterview ? "Using Gemini questions" : "Enable Gemini questions"}
                    </button>
                  }
                />
                {!jobData ? (
                  <EmptyState
                    icon={Sparkles}
                    title="No session loaded"
                    description="Run a resume analysis first to generate role-specific interview preparation questions."
                  />
                ) : (
                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="space-y-2.5 lg:col-span-5">
                      {interviewQuestions.map((question, index) => {
                        const selected = selectedInterviewQuestion === question.question;
                        return (
                          <button
                            key={`${question.category}-${index}`}
                            type="button"
                            onClick={() => {
                              setSelectedInterviewQuestion(question.question);
                              setInterviewEvaluation(null);
                            }}
                            className={`w-full rounded-xl border p-4 text-left transition ${
                              selected
                                ? "border-violet-500 bg-violet-50/70 shadow-xs dark:border-violet-500/60 dark:bg-violet-500/10"
                                : "rf-card hover:border-slate-300 dark:hover:border-slate-700"
                            }`}
                          >
                            <Badge variant={selected ? "brand" : "neutral"} className="mb-2 capitalize">
                              {question.category}
                            </Badge>
                            <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                              {question.question}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="rf-card flex flex-col p-6 lg:col-span-7">
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Your Answer
                      </label>
                      <textarea
                        rows={8}
                        value={interviewAnswer}
                        onChange={(e) => setInterviewAnswer(e.target.value)}
                        placeholder="Write your response as you would explain it in an interview..."
                        className="rf-input w-full p-3.5 text-sm"
                      />
                      <div className="mt-3 flex justify-end">
                        <button
                          type="button"
                          onClick={handleEvaluateInterviewAnswer}
                          disabled={!interviewAnswer.trim() || Boolean(loadingMsg)}
                          className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs disabled:opacity-50"
                        >
                          {loadingMsg && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Evaluate Answer
                        </button>
                      </div>

                      {interviewEvaluation && (
                        <div className="mt-5 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 text-sm dark:border-emerald-500/25 dark:bg-emerald-500/5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {interviewEvaluation.feedback}
                          </p>
                          {interviewEvaluation.explanation && (
                            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                              {interviewEvaluation.explanation}
                            </p>
                          )}
                          {interviewEvaluation.missing_details.length > 0 && (
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                Missing details
                              </p>
                              <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
                                {interviewEvaluation.missing_details.map((detail) => (
                                  <li key={detail}>{detail}</li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {interviewEvaluation.suggested_answer && (
                            <div className="rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 dark:border-violet-500/25 dark:bg-violet-500/10">
                              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                                Suggested phrasing
                              </p>
                              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                                {interviewEvaluation.suggested_answer}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 11: AI CAREER ASSISTANT */}
            {tab === 11 && (
              <div className="rf-fade-in">
                <SectionHeading
                  title="AI Career Assistant"
                  description="Ask evidence-grounded questions about this resume, target role, skill gaps, or interview preparation."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setChatMessages([]);
                        setAssistantIntent("");
                      }}
                      disabled={chatMessages.length === 0 || isChatSending}
                      className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear chat
                    </button>
                  }
                />

                {!jobData ? (
                  <EmptyState
                    icon={MessageSquare}
                    title="No analysis session loaded"
                    description="Run a resume and job description analysis first so the assistant can ground every answer in your real evidence."
                    action={
                      <button
                        type="button"
                        onClick={() => setTab(1)}
                        className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
                      >
                        <Upload className="h-4 w-4" />
                        Upload Resume
                      </button>
                    }
                  />
                ) : (
                  <div className="rf-card flex flex-col overflow-hidden">
                    <div className="h-[460px] space-y-4 overflow-y-auto p-5">
                      {chatMessages.length === 0 ? (
                        <div className="mx-auto mt-16 max-w-md text-center">
                          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
                            <Sparkles className="h-5 w-5" />
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            Evidence-grounded career assistant
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Ask about your resume, gaps, or target role without inventing experience.
                          </p>
                          <div className="mt-5 flex flex-wrap justify-center gap-2">
                            {[
                              "Analyze my career gaps",
                              "How should I improve my resume?",
                              "Prepare interview questions",
                              "Explain my strongest evidence",
                            ].map((prompt) => (
                              <button
                                key={prompt}
                                type="button"
                                onClick={() => setAssistantIntent(prompt)}
                                className="rf-btn-secondary rounded-full px-3 py-1.5 text-xs"
                              >
                                {prompt}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <>
                          {chatMessages.map((message, index) => (
                            <div
                              key={index}
                              className={`flex ${
                                message.role === "user" ? "justify-end" : "justify-start"
                              }`}
                            >
                              <div
                                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                                  message.role === "user"
                                    ? "bg-violet-600 text-white"
                                    : "border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                                }`}
                              >
                                {message.role === "user" || !message.response ? (
                                  <p className="whitespace-pre-wrap">{message.text}</p>
                                ) : (
                                  <div className="space-y-4">
                                    <p className="whitespace-pre-wrap font-medium">
                                      {message.response.reply}
                                    </p>
                                    {message.response.sections.length > 0 && (
                                      <div className="space-y-2.5">
                                        {message.response.sections.map((section, sIdx) => (
                                          <section
                                            key={`${section.title}-${sIdx}`}
                                            className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/60"
                                          >
                                            <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                                              {section.title}
                                            </h4>
                                            <p className="whitespace-pre-wrap text-xs">
                                              {section.content}
                                            </p>
                                          </section>
                                        ))}
                                      </div>
                                    )}
                                    {message.response.action_steps.length > 0 && (
                                      <section>
                                        <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                                          Next steps
                                        </h4>
                                        <ol className="list-decimal space-y-1 pl-5 text-xs">
                                          {message.response.action_steps.map((step, i) => (
                                            <li key={`${i}-${step}`}>{step}</li>
                                          ))}
                                        </ol>
                                      </section>
                                    )}
                                    {message.response.roadmap.length > 0 && (
                                      <section>
                                        <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                                          Roadmap
                                        </h4>
                                        <div className="space-y-2">
                                          {message.response.roadmap.map((phase, pIdx) => (
                                            <div
                                              key={`${phase.phase}-${pIdx}`}
                                              className="rounded-xl border border-violet-200 bg-violet-50/40 p-3 text-xs dark:border-violet-500/25 dark:bg-violet-500/5"
                                            >
                                              <p className="font-semibold">
                                                {pIdx + 1}. {phase.phase}
                                              </p>
                                              <p className="mt-0.5 text-slate-600 dark:text-slate-400">
                                                {phase.goal}
                                              </p>
                                              {phase.tasks.length > 0 && (
                                                <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                                                  {phase.tasks.map((task, tIdx) => (
                                                    <li key={`${tIdx}-${task}`}>{task}</li>
                                                  ))}
                                                </ul>
                                              )}
                                              {phase.deliverable && (
                                                <p className="mt-1.5">
                                                  <strong>Deliverable:</strong> {phase.deliverable}
                                                </p>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      </section>
                                    )}
                                    {message.response.caveat && (
                                      <p className="border-l-2 border-amber-400 pl-3 text-xs text-slate-500 dark:text-slate-400">
                                        {message.response.caveat}
                                      </p>
                                    )}
                                    {message.response.grounded_sources.length > 0 && (
                                      <p className="text-[11px] text-slate-400">
                                        Evidence: {message.response.grounded_sources.join(", ")}
                                      </p>
                                    )}
                                  </div>
                                )}
                                {message.response?.suggestions &&
                                  message.response.suggestions.length > 0 && (
                                    <div className="mt-3 flex flex-wrap gap-1.5">
                                      {message.response.suggestions.map((suggestion) => (
                                        <button
                                          key={suggestion}
                                          type="button"
                                          onClick={() => setAssistantIntent(suggestion)}
                                          className="rounded-full border border-violet-300 px-2.5 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-50 dark:border-violet-500/40 dark:text-violet-300 dark:hover:bg-violet-500/15"
                                        >
                                          {suggestion}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                              </div>
                            </div>
                          ))}
                          {isChatSending && (
                            <div className="flex justify-start">
                              <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-500" />
                                Thinking...
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="flex gap-2.5 border-t border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                      <input
                        value={assistantIntent}
                        onChange={(e) => setAssistantIntent(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendChat();
                          }
                        }}
                        placeholder="Ask a question about this resume or target job..."
                        className="rf-input flex-1 px-3.5 py-2.5 text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleSendChat}
                        disabled={!assistantIntent.trim() || isChatSending}
                        className="rf-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-50"
                      >
                        <Send className="h-4 w-4" />
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 12: AI SETTINGS */}
            {tab === 12 && <AISettingsView />}
          </main>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {jobToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
        >
          <div className="rf-card rf-fade-in w-full max-w-sm p-6">
            <h3
              id="delete-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-50"
            >
              Delete saved session?
            </h3>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              This will permanently remove the saved analysis and tailored resume from your history.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setJobToDelete(null)}
                className="rf-btn-secondary px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteHistory}
                className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        authMode={authMode}
        onSwitchMode={(mode) => {
          setAuthMode(mode);
          setAuthError("");
        }}
        authFullName={authFullName}
        setAuthFullName={setAuthFullName}
        authEmail={authEmail}
        setAuthEmail={setAuthEmail}
        authPhone={authPhone}
        setAuthPhone={setAuthPhone}
        authLocation={authLocation}
        setAuthLocation={setAuthLocation}
        authAge={authAge}
        setAuthAge={setAuthAge}
        authEducation={authEducation}
        setAuthEducation={setAuthEducation}
        authOtp={authOtp}
        setAuthOtp={setAuthOtp}
        authOtpPurpose={authOtpPurpose}
        authOtpIdentifier={authOtpIdentifier}
        authPassword={authPassword}
        setAuthPassword={setAuthPassword}
        authConfirmPassword={authConfirmPassword}
        setAuthConfirmPassword={setAuthConfirmPassword}
        authError={authError}
        authSubmitting={authSubmitting}
        onSubmit={handleAuthSubmit}
      />
    </>
  );
}

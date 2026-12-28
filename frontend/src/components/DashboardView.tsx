"use client";

import React from "react";
import {
  ArrowRight,
  BarChart3,
  Clock,
  Compass,
  FilePlus2,
  FileText,
  History,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { AuthUser } from "@/lib/api";
import { JobHistoryItem } from "@/lib/types";
import { TabId } from "./Sidebar";
import { Badge } from "./ui";

export function DashboardView({
  authUser,
  history,
  savedVersionsCount,
  onNavigate,
  onSelectHistory,
}: {
  authUser: AuthUser | null;
  history: JobHistoryItem[];
  savedVersionsCount: number;
  onNavigate: (tab: TabId) => void;
  onSelectHistory: (jobId: string) => void;
}) {
  const totalAnalyses = history.length;
  const completedResumes = history.filter((item) => item.status === "completed").length;
  const scores = history
    .map((item) => item.after_score ?? item.before_score)
    .filter((s): s is number => typeof s === "number");
  const averageScore =
    scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;

  const firstName = authUser?.full_name?.trim().split(/\s+/)[0] || null;

  const stats = [
    {
      label: "Total Analyses",
      value: totalAnalyses > 0 ? String(totalAnalyses) : "0",
      sub: totalAnalyses > 0 ? "Saved sessions" : "No sessions yet",
      icon: FileText,
    },
    {
      label: "Tailored Resumes",
      value: completedResumes > 0 ? String(completedResumes) : "0",
      sub: completedResumes > 0 ? "Completed builds" : "Build your first one",
      icon: Sparkles,
    },
    {
      label: "Average ATS Score",
      value: averageScore !== null ? `${averageScore}` : "—",
      sub: averageScore !== null ? "Across scored resumes" : "Run an analysis",
      icon: BarChart3,
    },
    {
      label: "Loaded Versions",
      value: savedVersionsCount > 0 ? String(savedVersionsCount) : "—",
      sub: savedVersionsCount > 0 ? "Active session snapshots" : "Open a session to view",
      icon: History,
    },
  ];

  const quickActions: Array<{
    tab: TabId;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      tab: 5,
      title: "Create Resume",
      description: "Build a clean ATS-friendly resume from scratch with live preview.",
      icon: FilePlus2,
    },
    {
      tab: 1,
      title: "Upload & Analyze",
      description: "Upload a PDF, DOCX, TXT, or image resume and compare to a JD.",
      icon: Upload,
    },
    {
      tab: 6,
      title: "Evidence Explorer",
      description: "Verify every claim against your resume and GitHub evidence.",
      icon: ShieldCheck,
    },
    {
      tab: 8,
      title: "Career Gap Analysis",
      description: "Spot strong, partial, and missing skills for your target role.",
      icon: Compass,
    },
    {
      tab: 10,
      title: "Interview Prep",
      description: "Practice role-specific questions with structured feedback.",
      icon: Sparkles,
    },
    {
      tab: 11,
      title: "AI Career Assistant",
      description: "Ask evidence-grounded questions about your resume and roadmap.",
      icon: MessageSquare,
    },
  ];

  return (
    <div className="rf-fade-in space-y-6">
      {/* Welcome Banner */}
      <section className="rf-card relative overflow-hidden p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-violet-500/10 blur-3xl dark:bg-violet-500/15" />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-xl">
            <Badge variant="brand" className="mb-3">
              <ShieldCheck className="h-3 w-3" />
              Evidence-Based Workspace
            </Badge>
            <h2 className="font-[family-name:var(--font-manrope)] text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
              {firstName ? `Welcome back, ${firstName}` : "Welcome to ResumeForge AI"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Build truth-grounded resumes, measure alignment against target job descriptions, verify claims with evidence, and prepare confidently for interviews.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate(5)}
              className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
            >
              <FilePlus2 className="h-4 w-4" />
              Create Resume
            </button>
            <button
              type="button"
              onClick={() => onNavigate(1)}
              className="rf-btn-secondary inline-flex items-center gap-2 px-4 py-2.5 text-sm"
            >
              <Upload className="h-4 w-4" />
              Upload Resume
            </button>
          </div>
        </div>
      </section>

      {/* Statistics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="rf-card p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {stat.label}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-[family-name:var(--font-manrope)] text-2xl font-bold text-slate-900 dark:text-slate-50">
                {stat.value}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stat.sub}
              </p>
            </div>
          );
        })}
      </section>

      {/* Recent Activity + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rf-card p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h3>
            {history.length > 0 && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {history.length} total
              </span>
            )}
          </div>
          {history.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-800">
              <Clock className="mb-2.5 h-6 w-6 text-slate-400" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No activity yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {authUser
                  ? "Upload a resume or create a new one to see your history here."
                  : "Sign in and run an analysis to save your sessions."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {history.slice(0, 6).map((item) => (
                <button
                  key={item.job_id}
                  type="button"
                  onClick={() => onSelectHistory(item.job_id)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-left transition hover:border-violet-300 hover:bg-violet-50/40 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-violet-500/40 dark:hover:bg-violet-500/10"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.target_role || "Untitled Role"}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{item.status}</span>
                      {item.created_at && (
                        <> · {new Date(item.created_at).toLocaleDateString()}</>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {(item.after_score ?? item.before_score) !== null && (
                      <Badge variant={item.after_score !== null ? "success" : "neutral"}>
                        ATS {item.after_score ?? item.before_score}
                      </Badge>
                    )}
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-2">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.title}
                  type="button"
                  onClick={() => onNavigate(action.tab)}
                  className="rf-card rf-card-hover group flex flex-col items-start p-5 text-left"
                >
                  <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600 transition group-hover:bg-violet-600 group-hover:text-white dark:bg-violet-500/15 dark:text-violet-300 dark:group-hover:bg-violet-500 dark:group-hover:text-white">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {action.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {action.description}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-violet-600 dark:text-violet-400">
                    Open
                    <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

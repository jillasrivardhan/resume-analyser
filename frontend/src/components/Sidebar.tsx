"use client";

import React from "react";
import {
  BarChart3,
  BookOpen,
  Compass,
  Edit3,
  FileText,
  Github,
  History,
  LayoutDashboard,
  MessageSquare,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AuthUser } from "@/lib/api";
import { JobHistoryItem } from "@/lib/types";

export type TabId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

interface NavGroup {
  label: string;
  items: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { id: 0, label: "Dashboard", icon: LayoutDashboard },
      { id: 5, label: "Create Resume", icon: FileText },
      { id: 3, label: "Resume Editor", icon: Edit3 },
    ],
  },
  {
    label: "Resume Tools",
    items: [
      { id: 1, label: "Upload Resume", icon: Upload },
      { id: 2, label: "GitHub Projects", icon: Github },
      { id: 4, label: "ATS Score", icon: BarChart3 },
      { id: 6, label: "Evidence Explorer", icon: ShieldCheck },
      { id: 7, label: "Resume Versions", icon: History },
    ],
  },
  {
    label: "Career Intelligence",
    items: [
      { id: 8, label: "Career Gap Analysis", icon: Compass },
      { id: 9, label: "Projects & Learning", icon: BookOpen },
      { id: 10, label: "Interview Prep", icon: Sparkles },
      { id: 11, label: "AI Career Assistant", icon: MessageSquare },
    ],
  },
  {
    label: "Account",
    items: [
      { id: 12, label: "AI Settings", icon: Settings },
    ],
  },
];

export function Sidebar({
  tab,
  onSelectTab,
  collapsed,
  mobileOpen,
  onCloseMobile,
  onNewTask,
  workspaceQuery,
  onWorkspaceQueryChange,
  history,
  activeJobId,
  onSelectHistory,
  onDeleteHistory,
  authUser,
  onOpenLogin,
}: {
  tab: TabId;
  onSelectTab: (tab: TabId) => void;
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNewTask: () => void;
  workspaceQuery: string;
  onWorkspaceQueryChange: (q: string) => void;
  history: JobHistoryItem[];
  activeJobId: string | null;
  onSelectHistory: (jobId: string) => void;
  onDeleteHistory: (e: React.MouseEvent, jobId: string) => void;
  authUser: AuthUser | null;
  onOpenLogin: () => void;
}) {
  const query = workspaceQuery.trim().toLowerCase();

  const filteredHistory = history.filter((item) =>
    !query
      ? true
      : `${item.target_role} ${item.status} ${item.candidate_name}`
          .toLowerCase()
          .includes(query)
  );

  const renderContent = (isCompact: boolean) => (
    <div className="flex h-full flex-col">
      {/* Mobile drawer header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 lg:hidden dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-purple-700 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="font-[family-name:var(--font-manrope)] text-sm font-bold text-slate-900 dark:text-slate-50">
            ResumeForge AI
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Action */}
      <div className={`p-3 ${isCompact ? "px-2" : "px-3.5"}`}>
        <button
          type="button"
          onClick={() => {
            onNewTask();
            onCloseMobile();
          }}
          title={isCompact ? "New Resume Task" : undefined}
          className={`rf-btn-primary flex w-full items-center justify-center gap-2 text-sm ${
            isCompact ? "h-10 px-0" : "px-3.5 py-2.5"
          }`}
        >
          <Plus className="h-4 w-4 shrink-0" />
          {!isCompact && <span>New Resume Task</span>}
        </button>

        {!isCompact && (
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={workspaceQuery}
              onChange={(e) => onWorkspaceQueryChange(e.target.value)}
              placeholder="Search tools & resumes..."
              className="rf-input w-full py-1.5 pl-8 pr-3 text-xs"
              aria-label="Search workspace or previous actions"
            />
          </div>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav
        className={`flex-1 space-y-5 overflow-y-auto pb-4 ${isCompact ? "px-2" : "px-3"}`}
        aria-label="Workspace sections"
      >
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter(
            (item) => !query || item.label.toLowerCase().includes(query)
          );
          if (items.length === 0) return null;
          return (
            <div key={group.label}>
              {!isCompact && (
                <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        onCloseMobile();
                      }}
                      title={isCompact ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex w-full items-center gap-2.5 rounded-lg text-sm transition ${
                        isCompact ? "justify-center p-2.5" : "px-2.5 py-2 text-left"
                      } ${
                        active
                          ? "bg-violet-50 font-semibold text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                          : "font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                      }`}
                    >
                      {active && !isCompact && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-violet-600 dark:bg-violet-400" />
                      )}
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active
                            ? "text-violet-600 dark:text-violet-400"
                            : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                        }`}
                      />
                      {!isCompact && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Previous Resumes History */}
        {!isCompact && (
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="mb-1.5 flex items-center justify-between px-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Previous Resumes
              </span>
              {history.length > 0 && (
                <span className="text-[11px] text-slate-400">{history.length}</span>
              )}
            </div>
            {filteredHistory.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-slate-400 dark:text-slate-500">
                {history.length === 0
                  ? "Past analyses and tailored resumes appear here."
                  : "No matching sessions."}
              </p>
            ) : (
              <div className="space-y-1">
                {filteredHistory.map((item) => {
                  const isActive = activeJobId === item.job_id;
                  return (
                    <div
                      key={item.job_id}
                      onClick={() => {
                        onSelectHistory(item.job_id);
                        onCloseMobile();
                      }}
                      className={`group flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition ${
                        isActive
                          ? "bg-slate-900 text-white dark:bg-slate-800 dark:text-white"
                          : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/60"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">
                          {item.target_role || "Untitled Role"}
                        </div>
                        <div
                          className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${
                            isActive ? "text-slate-300" : "text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          <span className="capitalize">{item.status}</span>
                          {item.after_score !== null ? (
                            <span
                              className={`rounded px-1.5 py-0.5 font-semibold ${
                                isActive
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                              }`}
                            >
                              ATS {item.after_score}
                            </span>
                          ) : (
                            item.before_score !== null && (
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  isActive
                                    ? "bg-white/15 text-slate-200"
                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                }`}
                              >
                                ATS {item.before_score}
                              </span>
                            )
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => onDeleteHistory(e, item.job_id)}
                        className={`rounded-md p-1 opacity-60 transition hover:opacity-100 ${
                          isActive
                            ? "hover:bg-red-500/20 hover:text-red-300"
                            : "hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                        }`}
                        title="Delete saved session"
                        aria-label={`Delete ${item.target_role || "saved session"}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* Bottom Profile Footer */}
      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        {authUser ? (
          <div className={`flex items-center gap-2.5 ${isCompact ? "justify-center" : ""}`}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-xs font-semibold text-white">
              {(authUser.full_name || authUser.email || "U").charAt(0).toUpperCase()}
            </span>
            {!isCompact && (
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {authUser.full_name || authUser.email || "Signed in"}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {authUser.email || authUser.phone || (authUser.github_username ? `@${authUser.github_username}` : "Verified account")}
                </p>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              onOpenLogin();
              onCloseMobile();
            }}
            title={isCompact ? "Sign in" : undefined}
            className={`rf-btn-secondary flex w-full items-center justify-center text-xs ${
              isCompact ? "h-9 px-0" : "px-3 py-2"
            }`}
          >
            {isCompact ? "In" : "Sign in to save work"}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen dark:border-slate-800 dark:bg-slate-950 ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        {renderContent(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950">
            {renderContent(false)}
          </aside>
        </div>
      )}
    </>
  );
}

"use client";

import React from "react";
import {
  Github,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { AuthUser } from "@/lib/api";

export function Header({
  darkMode,
  onToggleDarkMode,
  sidebarCollapsed,
  onToggleSidebar,
  onOpenMobileMenu,
  oauthUrl,
  authLoading,
  authUser,
  onOpenLogin,
  onLogout,
}: {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobileMenu: () => void;
  oauthUrl: string | null;
  authLoading: boolean;
  authUser: AuthUser | null;
  onOpenLogin: () => void;
  onLogout: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {/* Mobile drawer trigger */}
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Desktop collapse toggle */}
          <button
            type="button"
            onClick={onToggleSidebar}
            className="hidden h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 lg:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          {/* Brand */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-sm shadow-violet-600/25">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-[family-name:var(--font-manrope)] text-base font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  ResumeForge AI
                </h1>
                <span className="hidden items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Evidence-Based AI
                </span>
              </div>
              <p className="hidden truncate text-xs text-slate-500 sm:block dark:text-slate-400">
                Truth-Grounded ATS Resume Builder &amp; Honest Career Assistant
              </p>
            </div>
          </div>
        </div>

        {/* Right controls */}
        <div className="flex shrink-0 items-center gap-2">
          {oauthUrl && (
            <a
              href={oauthUrl}
              className="rf-btn-secondary hidden items-center gap-1.5 px-3 py-1.5 text-xs sm:inline-flex"
              title="Connect GitHub account"
            >
              <Github className="h-3.5 w-3.5" />
              <span>GitHub</span>
            </a>
          )}

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="rf-btn-secondary inline-flex h-9 w-9 items-center justify-center"
            title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {darkMode ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-slate-600" />
            )}
          </button>

          {!authLoading && authUser ? (
            <div className="flex items-center gap-2">
              <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 py-1 pl-1.5 pr-3 md:flex dark:border-slate-800 dark:bg-slate-900">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 text-xs font-semibold text-white">
                  {(authUser.full_name || authUser.email || "U").charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 leading-tight">
                  <span className="block max-w-32 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {authUser.full_name || authUser.email || "Account"}
                  </span>
                  {(authUser.location || authUser.education_level) && (
                    <span className="block max-w-36 truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {[authUser.location, authUser.education_level].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenLogin}
              className="rf-btn-primary inline-flex items-center px-3.5 py-2 text-xs"
            >
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

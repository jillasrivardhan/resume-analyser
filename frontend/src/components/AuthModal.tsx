"use client";

import React, { useState } from "react";
import { AlertTriangle, Eye, EyeOff, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";

export function AuthModal({
  open,
  onClose,
  authMode,
  onSwitchMode,
  authFullName,
  setAuthFullName,
  authEmail,
  setAuthEmail,
  authPhone,
  setAuthPhone,
  authLocation,
  setAuthLocation,
  authAge,
  setAuthAge,
  authEducation,
  setAuthEducation,
  authOtp,
  setAuthOtp,
  authOtpPurpose,
  authOtpIdentifier,
  authPassword,
  setAuthPassword,
  authConfirmPassword,
  setAuthConfirmPassword,
  authError,
  authSubmitting,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  authMode: "login" | "signup";
  onSwitchMode: (mode: "login" | "signup") => void;
  authFullName: string;
  setAuthFullName: (v: string) => void;
  authEmail: string;
  setAuthEmail: (v: string) => void;
  authPhone: string;
  setAuthPhone: (v: string) => void;
  authLocation: string;
  setAuthLocation: (v: string) => void;
  authAge: string;
  setAuthAge: (v: string) => void;
  authEducation: string;
  setAuthEducation: (v: string) => void;
  authOtp: string;
  setAuthOtp: (v: string) => void;
  authOtpPurpose: "signup" | "login" | null;
  authOtpIdentifier: string;
  authPassword: string;
  setAuthPassword: (v: string) => void;
  authConfirmPassword: string;
  setAuthConfirmPassword: (v: string) => void;
  authError: string;
  authSubmitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="rf-card rf-fade-in max-h-[90vh] w-full max-w-md overflow-y-auto p-6 sm:p-7">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-purple-700 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="font-[family-name:var(--font-manrope)] text-xl font-bold text-slate-900 dark:text-slate-50"
              >
                {authOtpPurpose
                  ? "Verify your identity"
                  : authMode === "login"
                  ? "Welcome back"
                  : "Create your account"}
              </h2>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                {authOtpPurpose
                  ? "Enter the verification code to finish signing in."
                  : "Save resumes, run ATS analysis, and protect your data."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close authentication modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          {authOtpPurpose ? (
            <>
              <div className="flex items-start gap-2.5 rounded-xl border border-violet-200 bg-violet-50 p-3.5 text-sm text-violet-800 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Enter the 4-digit code sent to <strong>{authOtpIdentifier}</strong>.
                </span>
              </div>
              <div>
                <label
                  htmlFor="auth-otp-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  4-digit verification code
                </label>
                <input
                  id="auth-otp-input"
                  value={authOtp}
                  onChange={(e) => setAuthOtp(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{4}"
                  placeholder="0000"
                  required
                  className="rf-input w-full px-3 py-3 text-center text-2xl font-bold tracking-[0.5em]"
                />
              </div>
            </>
          ) : (
            <>
              {authMode === "signup" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full name
                  </label>
                  <input
                    value={authFullName}
                    onChange={(e) => setAuthFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    required
                    minLength={2}
                    className="rf-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email address
                </label>
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="rf-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {authMode === "signup" ? "Phone number" : "Phone number (alternative)"}
                </label>
                <input
                  type="tel"
                  value={authPhone}
                  onChange={(e) => setAuthPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  autoComplete="tel"
                  className="rf-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              {authMode === "signup" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Location
                      </label>
                      <input
                        value={authLocation}
                        onChange={(e) => setAuthLocation(e.target.value)}
                        placeholder="City, Country"
                        className="rf-input w-full px-3.5 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Age
                      </label>
                      <input
                        type="number"
                        min={13}
                        max={120}
                        value={authAge}
                        onChange={(e) => setAuthAge(e.target.value)}
                        placeholder="22"
                        className="rf-input w-full px-3.5 py-2.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Current study / education
                    </label>
                    <input
                      value={authEducation}
                      onChange={(e) => setAuthEducation(e.target.value)}
                      placeholder="B.Tech CSE, 3rd year"
                      className="rf-input w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    autoComplete={authMode === "login" ? "current-password" : "new-password"}
                    required
                    minLength={12}
                    placeholder="Minimum 12 characters"
                    className="rf-input w-full px-3.5 py-2.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {authMode === "signup" && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Confirm password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? "text" : "password"}
                      value={authConfirmPassword}
                      onChange={(e) => setAuthConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      minLength={12}
                      placeholder="Re-enter password"
                      className="rf-input w-full px-3.5 py-2.5 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                    >
                      {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {authError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={authSubmitting}
            className="rf-btn-primary flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm disabled:opacity-60"
          >
            {authSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {authSubmitting
                ? "Please wait..."
                : authOtpPurpose
                ? "Verify 4-digit code"
                : authMode === "login"
                ? "Continue with OTP"
                : "Create account"}
            </span>
          </button>
        </form>

        {!authOtpPurpose && (
          <div className="mt-5 border-t border-slate-200 pt-4 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {authMode === "login" ? "New to ResumeForge AI?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => onSwitchMode(authMode === "login" ? "signup" : "login")}
              className="font-semibold text-violet-600 hover:text-violet-700 hover:underline dark:text-violet-400 dark:hover:text-violet-300"
            >
              {authMode === "login" ? "Create an account" : "Sign in"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

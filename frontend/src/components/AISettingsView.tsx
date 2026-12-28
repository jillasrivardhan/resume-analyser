"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Loader2, PlugZap, Unplug } from "lucide-react";
import {
  AIProviderStatus,
  connectAIProvider,
  disconnectAIProvider,
  getAIProviderStatus,
  getAIUsage,
  AIUsageSummary,
  testAIProvider,
} from "@/lib/api";
import { SectionHeading } from "@/components/ui";

export function AISettingsView() {
  const [status, setStatus] = useState<AIProviderStatus | null>(null);
  const [usage, setUsage] = useState<AIUsageSummary | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  async function refreshStatus() {
    setLoading(true);
    try {
      setStatus(await getAIProviderStatus("gemini"));
      setUsage(await getAIUsage());
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "Failed to load provider status." });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshStatus();
  }, []);

  async function handleConnect() {
    if (!apiKey.trim()) {
      setMessage({ kind: "error", text: "Enter a Gemini API key." });
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      setStatus(await connectAIProvider("gemini", apiKey.trim()));
      setApiKey("");
      setShowKey(false);
      setMessage({ kind: "success", text: "Gemini connected successfully." });
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "Connection failed." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTest() {
    setSubmitting(true);
    setMessage(null);
    try {
      await testAIProvider("gemini");
      await refreshStatus();
      setMessage({ kind: "success", text: "Gemini connection validated." });
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "Validation failed." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDisconnect() {
    setSubmitting(true);
    setMessage(null);
    try {
      await disconnectAIProvider("gemini");
      setStatus(await getAIProviderStatus("gemini"));
      setMessage({ kind: "success", text: "Gemini disconnected. Core features remain available." });
    } catch (error) {
      setMessage({ kind: "error", text: error instanceof Error ? error.message : "Disconnect failed." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rf-fade-in space-y-6">
      <SectionHeading
        title="AI Settings"
        description="Connect your own Gemini key for optional AI enhancements. Core resume, ATS, gap, interview-bank, and export features never require a key."
      />

      <div className="rf-card max-w-2xl p-5">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading provider status...
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
                    <PlugZap className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Google Gemini</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Uses this account's provider credentials only
                    </p>
                  </div>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  status?.active
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {status?.active && <CheckCircle2 className="h-3.5 w-3.5" />}
                {status?.active ? "Connected" : "Not connected"}
              </span>
            </div>

            {status?.active && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                Stored key: <span className="font-mono">{status.key_hint || "...."}</span>
                {status.last_validation_at && (
                  <span className="ml-3">
                    Last validated: {new Date(status.last_validation_at).toLocaleString()}
                  </span>
                )}
              </div>
            )}

            <label className="mt-5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Gemini API key
            </label>
            <div className="mt-2 flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder={status?.active ? "Enter a replacement key" : "AIza..."}
                  className="rf-input w-full px-3 py-2.5 pr-10 text-sm"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((current) => !current)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                  aria-label={showKey ? "Hide API key" : "Show API key"}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={handleConnect}
                disabled={submitting || !apiKey.trim()}
                className="rf-btn-primary px-4 py-2 text-sm disabled:opacity-50"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : status?.active ? "Update" : "Connect"}
              </button>
            </div>

            {message && (
              <p
                className={`mt-3 rounded-lg px-3 py-2 text-xs ${
                  message.kind === "success"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                    : "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300"
                }`}
              >
                {message.text}
              </p>
            )}

            {status?.active && (
              <div className="mt-5 flex gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button type="button" onClick={handleTest} disabled={submitting} className="rf-btn-secondary px-3 py-2 text-xs">
                  Validate connection
                </button>
                <button type="button" onClick={handleDisconnect} disabled={submitting} className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs text-red-600">
                  <Unplug className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {usage && (
        <div className="rf-card max-w-2xl p-5">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">AI usage</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Application request counts only. Provider billing and credits are not included.
          </p>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {[
              ["Requests", usage.total_requests],
              ["Successful", usage.successful_requests],
              ["Failed", usage.failed_requests],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-slate-200 p-3 text-center dark:border-slate-800">
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100">{value}</p>
                <p className="text-[11px] text-slate-500">{label}</p>
              </div>
            ))}
          </div>
          {Object.keys(usage.by_feature).length > 0 && (
            <div className="mt-4 space-y-2">
              {Object.entries(usage.by_feature).map(([feature, counts]) => (
                <div key={feature} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-900/60">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{feature}</span>
                  <span className="text-slate-500">{counts.success} success / {counts.failure} failed</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

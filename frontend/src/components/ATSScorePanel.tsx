"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Plus, TrendingUp } from "lucide-react";
import { ATSAnalysis } from "@/lib/types";
import { Badge, ScoreRing } from "./ui";

function getScoreLabel(score: number): { label: string; note: string; variant: "success" | "brand" | "warning" } {
  if (score >= 80) {
    return {
      label: "Strong Alignment",
      note: "Your resume closely reflects key job requirements. Review recommendations for final polish.",
      variant: "success",
    };
  }
  if (score >= 60) {
    return {
      label: "Good Foundation",
      note: "Solid overlap with the target role. Closing verified keyword gaps can meaningfully improve alignment.",
      variant: "brand",
    };
  }
  return {
    label: "Needs Tailoring",
    note: "Several key requirements are missing or under-emphasized. Only add skills you genuinely have.",
    variant: "warning",
  };
}

export function ATSScorePanel({
  title,
  analysis,
  compareScore,
  onAddConfirmedKeyword,
}: {
  title: string;
  analysis: ATSAnalysis;
  compareScore?: number | null;
  onAddConfirmedKeyword?: (keyword: string) => void;
}) {
  const interpretation = getScoreLabel(analysis.overall_score);
  const delta =
    compareScore !== null && compareScore !== undefined
      ? analysis.overall_score - compareScore
      : null;

  return (
    <div className="rf-fade-in space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Overall Score Card */}
        <div className="rf-card flex flex-col justify-between p-6 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {title}
              </p>
              {delta !== null && (
                <Badge variant={delta >= 0 ? "success" : "warning"}>
                  <TrendingUp className="h-3 w-3" />
                  {delta >= 0 ? `+${delta}` : delta} pts
                </Badge>
              )}
            </div>

            <div className="my-6 flex flex-col items-center text-center">
              <ScoreRing score={analysis.overall_score} size={136} strokeWidth={11} />
              <div className="mt-4">
                <Badge variant={interpretation.variant}>{interpretation.label}</Badge>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {interpretation.note}
              </p>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            {Object.entries(analysis.breakdown).map(([k, v]) => (
              <div key={k}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="capitalize text-slate-600 dark:text-slate-300">
                    {k.replace(/_/g, " ")}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {v}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-600 to-purple-500 transition-all duration-500"
                    style={{ width: `${Math.max(0, Math.min(100, v))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {analysis.experience_match && !analysis.experience_match.meets_requirement && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div>
                <strong>Experience note:</strong> {analysis.experience_match.note}
              </div>
            </div>
          )}
        </div>

        {/* Keyword Breakdown */}
        <div className="rf-card flex flex-col gap-6 p-6 lg:col-span-8">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Matched Keywords
              </h3>
              <Badge variant="success">{analysis.matched_keywords.length} found</Badge>
            </div>
            {analysis.matched_keywords.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No direct keyword matches detected yet.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {analysis.matched_keywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {kw}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Missing Keywords
              </h3>
              <Badge variant={analysis.missing_keywords.length === 0 ? "success" : "warning"}>
                {analysis.missing_keywords.length} missing
              </Badge>
            </div>
            {analysis.missing_keywords.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>All extracted job description keywords are matched.</span>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {analysis.missing_keywords.map((mk) => (
                  <div
                    key={mk.keyword}
                    className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {mk.keyword}
                        </span>
                        <span className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
                          {mk.availability.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {mk.evidence}
                      </p>
                    </div>
                    {onAddConfirmedKeyword && (
                      <button
                        type="button"
                        onClick={() => onAddConfirmedKeyword(mk.keyword)}
                        className="rf-btn-secondary inline-flex items-center gap-1 self-start px-2.5 py-1 text-xs font-medium text-violet-700 dark:text-violet-300"
                      >
                        <Plus className="h-3 w-3" />
                        I know this — Add
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {analysis.recommendations && analysis.recommendations.length > 0 && (
            <div className="border-t border-slate-200 pt-5 dark:border-slate-800">
              <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                Actionable Recommendations
              </h3>
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {analysis.recommendations.map((rec, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            Note: ATS alignment scores estimate keyword and structure fit against the provided job description. They do not guarantee interview selection.
          </p>
        </div>
      </div>
    </div>
  );
}

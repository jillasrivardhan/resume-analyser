"use client";

import React from "react";
import { Download, Loader2, Plus, Trash2, X } from "lucide-react";
import { ResumeSchema } from "@/lib/types";
import { Badge, SectionHeading } from "./ui";

function LineItemsEditor({
  label,
  items,
  onChange,
  placeholder,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </h4>
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-violet-600 transition hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-500/10"
        >
          <Plus className="h-3 w-3" />
          Add
        </button>
      </div>
      <div className="space-y-2">
        {items.length === 0 && (
          <p className="text-xs text-slate-400 dark:text-slate-500">None added yet.</p>
        )}
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              value={item}
              onChange={(event) => {
                const next = [...items];
                next[index] = event.target.value;
                onChange(next);
              }}
              placeholder={placeholder || `${label.replace(/s$/, "")} detail`}
              className="rf-input w-full px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
              aria-label={`Remove ${label.replace(/s$/, "")}`}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResumeLivePreview({
  resume,
  isCreated,
  onDownload,
}: {
  resume: ResumeSchema;
  isCreated: boolean;
  onDownload: (format: "pdf" | "docx") => void;
}) {
  const hasAnyContent =
    resume.contact.full_name.trim() ||
    resume.summary.trim() ||
    resume.experience.length > 0 ||
    resume.education.length > 0 ||
    resume.projects.length > 0 ||
    Object.values(resume.skill_categories || {}).some((list) => list.some(Boolean));

  return (
    <div className="rf-card flex flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Live Preview
          </span>
          <Badge variant={isCreated ? "success" : "neutral"}>
            {isCreated ? "Ready to export" : "Draft"}
          </Badge>
        </div>
        {isCreated && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDownload("pdf")}
              className="rf-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              PDF
            </button>
            <button
              type="button"
              onClick={() => onDownload("docx")}
              className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              DOCX
            </button>
          </div>
        )}
      </div>

      <div className="bg-slate-100/70 p-4 sm:p-5 dark:bg-slate-950/60">
        <div className="min-h-[520px] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm sm:p-8">
          {!hasAnyContent ? (
            <div className="flex h-96 flex-col items-center justify-center text-center text-slate-400">
              <p className="text-sm font-medium text-slate-500">
                Your live resume preview
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-400">
                Start typing your details on the left to see your formatted resume update in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <header className="border-b border-slate-200 pb-4 text-center">
                <h3 className="font-[family-name:var(--font-manrope)] text-xl font-bold uppercase tracking-wide text-slate-900">
                  {resume.contact.full_name || "Your Name"}
                </h3>
                {resume.contact.headline && (
                  <p className="mt-0.5 text-xs font-medium text-slate-600">
                    {resume.contact.headline}
                  </p>
                )}
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {[
                    resume.contact.email,
                    resume.contact.phone,
                    resume.contact.location,
                    resume.contact.linkedin,
                    resume.contact.github,
                    resume.contact.website,
                  ]
                    .filter(Boolean)
                    .join("  |  ")}
                </p>
              </header>

              {resume.summary.trim() && (
                <section>
                  <h4 className="border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-900">
                    Summary
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {resume.summary}
                  </p>
                </section>
              )}

              {(resume.extra_sections?.[0]?.bullets || []).some((b) => b.trim()) && (
                <section>
                  <h4 className="border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-900">
                    Achievements
                  </h4>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700">
                    {resume.extra_sections?.[0]?.bullets
                      .filter((b) => b.trim())
                      .map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                  </ul>
                </section>
              )}

              {resume.experience.length > 0 && (
                <section>
                  <h4 className="border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-900">
                    Professional Experience
                  </h4>
                  <div className="mt-2 space-y-3">
                    {resume.experience.map((item, idx) => (
                      <div key={idx} className="text-xs">
                        <div className="flex flex-wrap justify-between gap-1 font-semibold text-slate-900">
                          <span>
                            {item.title || "Role Title"}
                            {item.company ? ` — ${item.company}` : ""}
                          </span>
                          <span className="font-normal text-slate-500">
                            {[item.start_date, item.end_date].filter(Boolean).join(" – ")}
                          </span>
                        </div>
                        {item.location && (
                          <p className="text-[11px] text-slate-500">{item.location}</p>
                        )}
                        {item.bullets.some((b) => b.trim()) && (
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-700">
                            {item.bullets
                              .filter((b) => b.trim())
                              .map((b, bi) => (
                                <li key={bi}>{b}</li>
                              ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {Object.values(resume.skill_categories || {}).some((items) =>
                items.some((s) => s.trim())
              ) && (
                <section>
                  <h4 className="border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-900">
                    Technical Skills
                  </h4>
                  <div className="mt-1.5 space-y-1 text-xs text-slate-700">
                    {Object.entries(resume.skill_categories || {}).map(([category, items]) => {
                      const clean = items.filter((s) => s.trim());
                      return clean.length > 0 ? (
                        <p key={category}>
                          <strong className="text-slate-900">{category}:</strong>{" "}
                          {clean.join(", ")}
                        </p>
                      ) : null;
                    })}
                  </div>
                </section>
              )}

              {resume.education.length > 0 && (
                <section>
                  <h4 className="border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-900">
                    Education
                  </h4>
                  <div className="mt-1.5 space-y-2 text-xs text-slate-700">
                    {resume.education.map((item, idx) => (
                      <div key={idx}>
                        <p className="font-semibold text-slate-900">
                          {item.degree || "Degree"}
                          {item.field_of_study ? `, ${item.field_of_study}` : ""}
                          {item.graduation_date ? ` | ${item.graduation_date}` : ""}
                        </p>
                        <p className="text-slate-600">
                          {item.institution || "Institution"}
                          {item.gpa ? ` · GPA: ${item.gpa}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {resume.projects.length > 0 && (
                <section>
                  <h4 className="border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-900">
                    Projects
                  </h4>
                  <div className="mt-1.5 space-y-2 text-xs text-slate-700">
                    {resume.projects.map((item, idx) => (
                      <div key={idx}>
                        <p className="font-semibold text-slate-900">
                          {item.name || "Project"}
                          {item.url && (
                            <span className="ml-1.5 font-normal text-violet-700">
                              ({item.url})
                            </span>
                          )}
                        </p>
                        {item.bullets.some((b) => b.trim()) && (
                          <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                            {item.bullets
                              .filter((b) => b.trim())
                              .map((b, bi) => (
                                <li key={bi}>{b}</li>
                              ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CreateResumeView({
  createDraft,
  createdResume,
  loadingMsg,
  onUpdateDraft,
  onCreate,
  onDownload,
}: {
  createDraft: ResumeSchema;
  createdResume: ResumeSchema | null;
  loadingMsg: string | null;
  onUpdateDraft: (resume: ResumeSchema) => void;
  onCreate: () => void;
  onDownload: (format: "pdf" | "docx") => void;
}) {
  const previewSource = createdResume ?? createDraft;

  return (
    <div className="rf-fade-in">
      <SectionHeading
        title="Create a New Resume"
        description="Fill in your verified details on the left. Your live preview updates automatically on the right."
        action={
          <button
            type="button"
            onClick={onCreate}
            disabled={Boolean(loadingMsg) || !createDraft.contact.full_name.trim()}
            className="rf-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm disabled:opacity-50"
          >
            {loadingMsg && <Loader2 className="h-4 w-4 animate-spin" />}
            Generate Resume
          </button>
        }
      />

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Form */}
        <div className="space-y-6 xl:col-span-7">
          {/* Contact Details */}
          <section className="rf-card p-6">
            <h3 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Contact Details
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["full_name", "Full name", "text", "Alex Morgan", true],
                  ["headline", "Professional title", "text", "e.g. Full-Stack Engineer", false],
                  ["email", "Email", "email", "you@example.com", false],
                  ["phone", "Phone", "tel", "+1 555 000 0000", false],
                  ["linkedin", "LinkedIn URL", "url", "https://linkedin.com/in/...", false],
                  ["github", "GitHub URL", "url", "https://github.com/...", false],
                  ["website", "Website (optional)", "url", "https://...", false],
                  ["location", "Location (optional)", "text", "City, Country", false],
                ] as const
              ).map(([key, label, type, placeholder, required]) => (
                <label key={key} className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {label} {required && <span className="text-red-500">*</span>}
                  <input
                    type={type}
                    value={createDraft.contact[key]}
                    onChange={(event) =>
                      onUpdateDraft({
                        ...createDraft,
                        contact: { ...createDraft.contact, [key]: event.target.value },
                      })
                    }
                    placeholder={placeholder}
                    className="rf-input mt-1.5 w-full px-3.5 py-2 text-sm font-normal"
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Professional Summary */}
          <section className="rf-card p-6">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Professional Summary
              </h3>
              <span className="text-xs text-slate-400">
                {createDraft.summary.length} chars
              </span>
            </div>
            <textarea
              rows={4}
              value={createDraft.summary}
              onChange={(event) =>
                onUpdateDraft({ ...createDraft, summary: event.target.value })
              }
              placeholder="Write a concise 2–3 sentence summary grounded in your actual experience and target role."
              className="rf-input w-full p-3.5 text-sm"
            />
          </section>

          {/* Work Experience */}
          <section className="rf-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Professional Experience
              </h3>
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft({
                    ...createDraft,
                    experience: [
                      ...createDraft.experience,
                      {
                        source_id: "",
                        company: "",
                        title: "",
                        location: "",
                        start_date: "",
                        end_date: "",
                        bullets: [],
                      },
                    ],
                  })
                }
                className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Experience
              </button>
            </div>
            <div className="space-y-4">
              {createDraft.experience.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  No roles added yet. Click &ldquo;Add Experience&rdquo; to include your work history.
                </p>
              ) : (
                createDraft.experience.map((experience, index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Role #{index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDraft({
                            ...createDraft,
                            experience: createDraft.experience.filter(
                              (_, itemIndex) => itemIndex !== index
                            ),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(
                        [
                          ["company", "Company", "Company name"],
                          ["location", "Location", "e.g. Bengaluru"],
                          ["title", "Job title", "Role title"],
                          ["start_date", "Start date", "e.g. Jan 2022"],
                          ["end_date", "End date", "e.g. Present"],
                        ] as const
                      ).map(([key, label, placeholder]) => (
                        <label
                          key={key}
                          className="text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {label}
                          <input
                            value={experience[key]}
                            onChange={(event) => {
                              const next = [...createDraft.experience];
                              next[index] = { ...experience, [key]: event.target.value };
                              onUpdateDraft({ ...createDraft, experience: next });
                            }}
                            placeholder={placeholder}
                            className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                          />
                        </label>
                      ))}
                    </div>
                    <div className="mt-4">
                      <LineItemsEditor
                        label="Responsibilities & Achievements"
                        items={experience.bullets}
                        placeholder="Describe a concrete responsibility or measurable outcome"
                        onChange={(bullets) => {
                          const next = [...createDraft.experience];
                          next[index] = { ...experience, bullets };
                          onUpdateDraft({ ...createDraft, experience: next });
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Skills */}
          <section className="rf-card p-6">
            <h3 className="mb-4 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Technical Skills
            </h3>
            <div className="grid gap-5 sm:grid-cols-2">
              {Object.entries(createDraft.skill_categories || {}).map(([category, skills]) => (
                <LineItemsEditor
                  key={category}
                  label={category}
                  items={skills}
                  onChange={(items) => {
                    const categories = {
                      ...(createDraft.skill_categories || {}),
                      [category]: items,
                    };
                    onUpdateDraft({
                      ...createDraft,
                      skill_categories: categories,
                      skills: Object.values(categories).flat(),
                    });
                  }}
                />
              ))}
            </div>
          </section>

          {/* Education */}
          <section className="rf-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Education
              </h3>
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft({
                    ...createDraft,
                    education: [
                      ...createDraft.education,
                      {
                        source_id: "",
                        institution: "",
                        degree: "",
                        field_of_study: "",
                        graduation_date: "",
                        gpa: "",
                      },
                    ],
                  })
                }
                className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Education
              </button>
            </div>
            <div className="space-y-4">
              {createDraft.education.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Optional — add your academic background.
                </p>
              ) : (
                createDraft.education.map((education, index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                  >
                    <div className="mb-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDraft({
                            ...createDraft,
                            education: createDraft.education.filter(
                              (_, itemIndex) => itemIndex !== index
                            ),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(
                        [
                          ["institution", "Institution", "School or university"],
                          ["degree", "Degree", "e.g. Bachelor of Technology"],
                          ["field_of_study", "Field of study", "e.g. Computer Science"],
                          ["graduation_date", "Graduation date", "e.g. May 2025"],
                          ["gpa", "GPA (optional)", "e.g. 8.5/10"],
                        ] as const
                      ).map(([key, label, placeholder]) => (
                        <label
                          key={key}
                          className="text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {label}
                          <input
                            value={education[key]}
                            onChange={(event) => {
                              const next = [...createDraft.education];
                              next[index] = { ...education, [key]: event.target.value };
                              onUpdateDraft({ ...createDraft, education: next });
                            }}
                            placeholder={placeholder}
                            className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Projects */}
          <section className="rf-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Projects
              </h3>
              <button
                type="button"
                onClick={() =>
                  onUpdateDraft({
                    ...createDraft,
                    projects: [
                      ...createDraft.projects,
                      {
                        source_type: "resume",
                        source_id: "",
                        name: "",
                        url: "",
                        tech_stack: [],
                        bullets: [],
                      },
                    ],
                  })
                }
                className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Project
              </button>
            </div>
            <div className="space-y-4">
              {createDraft.projects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  Optional — add personal, academic, or open-source projects.
                </p>
              ) : (
                createDraft.projects.map((project, index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40"
                  >
                    <div className="mb-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDraft({
                            ...createDraft,
                            projects: createDraft.projects.filter(
                              (_, itemIndex) => itemIndex !== index
                            ),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </div>
                    <div className="mb-4 grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Project name
                        <input
                          value={project.name}
                          onChange={(event) => {
                            const next = [...createDraft.projects];
                            next[index] = { ...project, name: event.target.value };
                            onUpdateDraft({ ...createDraft, projects: next });
                          }}
                          placeholder="Project name"
                          className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                        />
                      </label>
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Project / GitHub URL
                        <input
                          value={project.url}
                          onChange={(event) => {
                            const next = [...createDraft.projects];
                            next[index] = { ...project, url: event.target.value };
                            onUpdateDraft({ ...createDraft, projects: next });
                          }}
                          placeholder="https://github.com/..."
                          className="rf-input mt-1 w-full px-3 py-2 text-sm font-normal"
                        />
                      </label>
                    </div>
                    <LineItemsEditor
                      label="Project details"
                      items={project.bullets}
                      onChange={(bullets) => {
                        const next = [...createDraft.projects];
                        next[index] = { ...project, bullets };
                        onUpdateDraft({ ...createDraft, projects: next });
                      }}
                    />
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Achievements */}
          <section className="rf-card p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Achievements
              </h3>
              <button
                type="button"
                onClick={() => {
                  const section = createDraft.extra_sections?.[0] ?? {
                    title: "Achievements",
                    bullets: [],
                  };
                  onUpdateDraft({
                    ...createDraft,
                    extra_sections: [{ ...section, bullets: [...section.bullets, ""] }],
                  });
                }}
                className="rf-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Achievement
              </button>
            </div>
            <div className="space-y-2">
              {(createDraft.extra_sections?.[0]?.bullets || []).length === 0 ? (
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Optional — add awards, recognitions, or key accomplishments.
                </p>
              ) : (
                (createDraft.extra_sections?.[0]?.bullets || []).map((achievement, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      value={achievement}
                      onChange={(event) => {
                        const section = createDraft.extra_sections?.[0] ?? {
                          title: "Achievements",
                          bullets: [],
                        };
                        const bullets = [...section.bullets];
                        bullets[index] = event.target.value;
                        onUpdateDraft({
                          ...createDraft,
                          extra_sections: [{ ...section, bullets }],
                        });
                      }}
                      placeholder="Describe an achievement"
                      className="rf-input w-full px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const section = createDraft.extra_sections?.[0] ?? {
                          title: "Achievements",
                          bullets: [],
                        };
                        onUpdateDraft({
                          ...createDraft,
                          extra_sections: [
                            {
                              ...section,
                              bullets: section.bullets.filter(
                                (_, itemIndex) => itemIndex !== index
                              ),
                            },
                          ],
                        });
                      }}
                      aria-label="Remove achievement"
                      className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onCreate}
              disabled={Boolean(loadingMsg) || !createDraft.contact.full_name.trim()}
              className="rf-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-50"
            >
              {loadingMsg && <Loader2 className="h-4 w-4 animate-spin" />}
              Generate Resume
            </button>
          </div>
        </div>

        {/* Right: Live Preview */}
        <div className="xl:col-span-5">
          <div className="xl:sticky xl:top-24">
            <ResumeLivePreview
              resume={previewSource}
              isCreated={Boolean(createdResume)}
              onDownload={onDownload}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

# ResumeForge AI Architecture

## Runtime components

- Next.js frontend: resume, analysis, evidence, version, career, interview, and agent assistant experiences.
- FastAPI backend: authentication, resume parsing/export, jobs, GitHub, career, evidence, and agent APIs.
- SQLAlchemy database: SQLite for local development and PostgreSQL for containers.
- Redis/ARQ: optional production cache and background worker queue.
- Gemini: optional structured text and image generation; deterministic fallbacks remain active.
- LangGraph: supervisor workflow graph with specialist agent nodes and human approval.

## Core data flow

1. Resume upload or pasted text is parsed into a structured resume and persisted.
2. Job description analysis creates a structured profile.
3. ATS evaluation combines exact matching, aliases, section, impact, formatting, and GitHub evidence.
4. Evidence records link resume claims and GitHub repositories to job requirements.
5. Tailoring verifies every skill, project, experience field, and statement.
6. Resume versions preserve original, tailored, edited, and restored states.
7. Career gap and interview services compare evidence against the structured job profile.
8. Agent workflows add routing, state persistence, human approval, and verification checkpoints.

## Grounding invariant

The tailored output is never considered verified solely because an LLM produced valid JSON. The deterministic verifier preserves original factual fields and removes experience, projects, skills, metrics, and achievements without source evidence.

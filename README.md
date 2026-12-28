# ResumeForge AI

ResumeForge AI is a web application for analyzing resumes against job descriptions, finding relevant GitHub projects, tailoring resume content, and creating a new resume from structured user input.

## Features

- Upload resumes in PDF, DOCX, TXT, PNG, JPG/JPEG, or WEBP format (up to 10 MB).
- Extract resume details and review ATS keywords and scores against a job description.
- Discover relevant public GitHub repositories and use repository details as supporting project evidence.
- Tailor resume content and edit the result, including adding keywords to the tailored resume.
- Export resumes as PDF or DOCX.
- Create a new resume using the built-in Sai-style section structure, with separate fields for contact details, summary, work experience, skills, education, and projects.
- Use a guest session without configuring GitHub OAuth.

Gemini is optional for text-based parsing, keyword extraction, and tailoring because local fallbacks are available. Image-based resume parsing uses Gemini Vision and requires a Gemini API key.

## Technology

- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS
- **Backend:** Python 3.11, FastAPI, SQLAlchemy, Pydantic
- **Local development:** SQLite and in-process background jobs
- **Container configuration:** Docker Compose, PostgreSQL, Redis, and an ARQ worker

## Project layout

```text
backend/
  app/
    api/v1/       FastAPI endpoints for auth, resumes, jobs, and GitHub
    core/         Settings, database setup, and security helpers
    models/       Database models
    schemas/      Request and response models
    services/     Resume parsing, ATS scoring, tailoring, exports, and GitHub
    workers/      Background job tasks
  tests/          Backend tests
frontend/
  src/app/        Next.js application pages and global styles
  src/lib/        API client and frontend types
docker-compose.yml
```

## Run locally

### Prerequisites

- Python 3.11
- Node.js 22 and npm
- Git

The local configuration uses SQLite and does not require PostgreSQL, Redis, Gemini, or GitHub OAuth.

### 1. Start the backend

In PowerShell, from the repository root:

```powershell
py -3.11 -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
Set-Location backend
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

If PowerShell prevents virtual-environment activation, allow it for the current terminal with `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`, then activate again.

The backend creates its local SQLite database automatically. Keep this terminal running.

### 2. Start the frontend

Open a second PowerShell terminal at the repository root:

```powershell
Set-Location frontend
npm ci
$env:NEXT_PUBLIC_API_URL = "http://localhost:8000"
npm run dev
```

Open:

- App: <http://localhost:3000>
- API documentation: <http://localhost:8000/docs>
- Backend health check: <http://localhost:8000/health>

The frontend defaults to `http://localhost:8000` for its API. Set `NEXT_PUBLIC_API_URL` before starting Next.js if the backend is hosted elsewhere.

### Optional environment configuration

The backend reads environment variables and `.env` files. For local use, its defaults enable development mode with SQLite. To configure optional integrations, create a `.env` file in the repository root:

```dotenv
LOCAL_DEV_MODE=true
FRONTEND_URL=http://localhost:3000
JWT_SECRET=replace-with-a-long-random-secret
CREDENTIAL_ENCRYPTION_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_REDIRECT_URI=http://localhost:8000/api/v1/auth/github/callback
```

- Gemini features are optional. Users connect their own key in `AI Settings`; core resume, ATS, gap, interview-bank, export, and fallback workflows do not require it.
- AI Settings displays request counts and feature success/failure totals; it does not infer provider billing or credits.
- Scanned PDFs and images use local OCR when Tesseract is installed. Gemini Vision remains optional and can improve image extraction quality.
- GitHub OAuth credentials are optional; public GitHub username lookup is available without OAuth.
- When using Docker Compose, the backend switches to PostgreSQL and Redis. Configure `DATABASE_URL` and `REDIS_URL` for that deployment; the Compose file supplies container-specific values.
- Do not commit `.env` or real credentials. Use strong, unique secrets outside local development.

## Backend API overview

All API routes are under `/api/v1`:

| Area | Routes |
| --- | --- |
| Authentication | `/auth/guest`, `/auth/github/login`, `/auth/github/callback`, `/auth/me` |
| Resumes | `/resumes/upload`, `/resumes/create`, `/resumes/export`, `/resumes/{resume_id}` |
| Jobs | `/jobs`, `/jobs/analyze`, `/jobs/tailor`, `/jobs/{job_id}`, `/jobs/{job_id}/tailored`, `/jobs/{job_id}/export` |
| GitHub | `/github/validate`, `/github/sync`, `/github/repos` |
| AI providers | `/ai-providers/status`, `/ai-providers/connect`, `/ai-providers/{provider}/test`, `/ai-providers/{provider}` |

Interactive request and response schemas are available at `/docs` when the backend is running.

## Tests and checks

Run backend tests from the `backend` directory with the virtual environment activated:

```powershell
python -m pytest
```

Build the frontend from the `frontend` directory:

```powershell
npm run build
```

The current frontend `lint` script runs `next lint`, but the repository does not include an ESLint configuration; it may open Next.js's interactive lint setup instead of running checks.

## Docker Compose

The Compose configuration defines PostgreSQL, Redis, the backend, a background worker, and the frontend. It requires Docker Compose and a root `.env` file because the backend and worker use `env_file`.

The frontend image no longer requires a `/public` directory. PostgreSQL, Redis, backend, worker, and frontend container health/restart behavior is configured in `docker-compose.yml`.

## Data and troubleshooting

- Local development creates `backend/resumeforge_local.db`. The file is ignored by Git and can be removed if you intentionally want to reset local application data.
- If the app cannot reach the backend, confirm both servers are running and that `NEXT_PUBLIC_API_URL` points to the backend origin.
- A `Failed to fetch` message usually means the backend is stopped, unreachable, or has rejected the request. Check the backend terminal and `/health`.
- Gemini authentication or quota errors can disable Gemini-backed generation. Text workflows have local fallbacks; image parsing needs a working Gemini API key.
- Uploaded files must use a supported type and be no larger than 10 MB.

# Production Deployment

## Required production secrets

- `APP_ENV=production`
- `LOCAL_DEV_MODE=false`
- `JWT_SECRET`: at least 32 cryptographically random characters
- `ENCRYPTION_KEY` or `CREDENTIAL_ENCRYPTION_KEY`: at least 32 cryptographically random characters
- `POSTGRES_USER`
- `POSTGRES_PASSWORD`
- `POSTGRES_DB`
- `DATABASE_URL`
- `REDIS_URL`
- `FRONTEND_URL`
- `SESSION_COOKIE_SECURE=true`
- Gemini credentials are configured by each authenticated user through AI Settings; no developer key is required
- Optional local OCR requires the Tesseract executable plus the Python `pytesseract`/Pillow dependencies
- GitHub OAuth credentials only if OAuth is enabled

The backend refuses to start if production JWT or encryption secrets use known development values or are too short.

## Docker Compose

```powershell
docker compose up --build
```

Services:

- PostgreSQL with persistent `pgdata`
- Redis with persistent `redisdata`
- FastAPI backend
- ARQ worker
- Next.js frontend

Run migrations before starting application traffic:

```powershell
Set-Location backend
python -m alembic upgrade head
```

Health endpoints:

- `GET /health`: process health
- `GET /ready`: database readiness

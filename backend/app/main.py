from contextlib import asynccontextmanager
import logging
import time
import uuid

from fastapi import FastAPI
from fastapi import Request
from sqlalchemy import text
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.api.v1 import auth, agents, ai_providers, career, github, jobs, resumes
from app.core.config import get_settings
from app.core.db import AsyncSessionLocal, init_db

settings = get_settings()
limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])
logger = logging.getLogger("resumeforge.access")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.validate_production_secrets()
    await init_db()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL, "http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def csrf_origin_middleware(request: Request, call_next):
    if request.method.upper() in {"POST", "PUT", "PATCH", "DELETE"}:
        if request.cookies.get(settings.SESSION_COOKIE_NAME):
            origin = request.headers.get("origin")
            if origin:
                allowed_origins = {settings.FRONTEND_URL.rstrip("/"), "http://localhost:3000", "http://127.0.0.1:3000"}
                if origin.rstrip("/") not in allowed_origins:
                    from fastapi.responses import JSONResponse
                    return JSONResponse(status_code=403, content={"detail": "Invalid request origin."})
            csrf_cookie = request.cookies.get("rf_csrf")
            csrf_header = request.headers.get("x-csrf-token")
            if origin and csrf_cookie and not csrf_header:
                from fastapi.responses import JSONResponse
                return JSONResponse(status_code=403, content={"detail": "CSRF token required."})
            if origin and csrf_cookie and csrf_header and csrf_cookie != csrf_header:
                from fastapi.responses import JSONResponse
                return JSONResponse(status_code=403, content={"detail": "CSRF token is invalid."})
    return await call_next(request)

app.include_router(auth.router, prefix="/api/v1")
app.include_router(resumes.router, prefix="/api/v1")
app.include_router(github.router, prefix="/api/v1")
app.include_router(jobs.router, prefix="/api/v1")
app.include_router(career.router, prefix="/api/v1")
app.include_router(agents.router, prefix="/api/v1")
app.include_router(ai_providers.router, prefix="/api/v1")


@app.middleware("http")
async def observability_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    started = time.perf_counter()
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    response.headers["x-request-id"] = request_id
    logger.info(
        "request_completed",
        extra={
            "request_id": request_id,
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "duration_ms": duration_ms,
        },
    )
    return response


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "local_dev_mode": settings.LOCAL_DEV_MODE,
        "github_oauth_configured": bool(settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET),
    }


@app.get("/ready")
async def readiness():
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        return {"status": "ready"}
    except Exception:
        return {"status": "not_ready"}

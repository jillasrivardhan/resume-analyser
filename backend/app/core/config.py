from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ResumeForge AI"
    APP_ENV: str = "development"
    LOCAL_DEV_MODE: bool = True

    FRONTEND_URL: str = "http://localhost:3000"
    JWT_SECRET: str = "dev-secret-change-in-production-min-32-chars"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 15
    JWT_REFRESH_EXPIRE_DAYS: int = 30
    JWT_ISSUER: str = "resumeforge"
    JWT_AUDIENCE: str = "resumeforge-api"
    ENCRYPTION_KEY: str = ""
    SESSION_COOKIE_NAME: str = "rf_session"
    SESSION_COOKIE_SECURE: bool = False
    SESSION_COOKIE_SAMESITE: str = "lax"
    CREDENTIAL_ENCRYPTION_KEY: str = ""

    DATABASE_URL: str = "postgresql+asyncpg://resumeforge:resumeforge_dev@localhost:5432/resumeforge"
    LOCAL_DATABASE_URL: str = "sqlite+aiosqlite:///./resumeforge_local.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/github/callback"

    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True

    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_FROM_PHONE: str = ""

    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB

    @property
    def active_database_url(self) -> str:
        return self.LOCAL_DATABASE_URL if self.LOCAL_DEV_MODE else self.DATABASE_URL

    def validate_production_secrets(self) -> None:
        if self.APP_ENV.lower() == "production" or not self.LOCAL_DEV_MODE:
            weak_secrets = {
                "JWT_SECRET": {
                    "dev-secret-change-in-production-min-32-chars",
                    "change-me-to-a-64-char-random-secret-in-production",
                },
                "ENCRYPTION_KEY": {""},
            }
            if self.JWT_SECRET in weak_secrets["JWT_SECRET"] or len(self.JWT_SECRET) < 32:
                raise RuntimeError("JWT_SECRET must be a unique random secret of at least 32 characters in production.")
            if not self.ENCRYPTION_KEY or len(self.ENCRYPTION_KEY) < 32:
                raise RuntimeError("ENCRYPTION_KEY must be set to a unique random secret in production.")


@lru_cache
def get_settings() -> Settings:
    return Settings()

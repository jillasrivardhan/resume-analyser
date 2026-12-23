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
    JWT_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    ENCRYPTION_KEY: str = ""

    DATABASE_URL: str = "postgresql+asyncpg://resumeforge:resumeforge_dev@localhost:5432/resumeforge"
    LOCAL_DATABASE_URL: str = "sqlite+aiosqlite:///./resumeforge_local.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_REDIRECT_URI: str = "http://localhost:8000/api/v1/auth/github/callback"

    MAX_UPLOAD_BYTES: int = 10 * 1024 * 1024  # 10 MB

    @property
    def active_database_url(self) -> str:
        return self.LOCAL_DATABASE_URL if self.LOCAL_DEV_MODE else self.DATABASE_URL


@lru_cache
def get_settings() -> Settings:
    return Settings()

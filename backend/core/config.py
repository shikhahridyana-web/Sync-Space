from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Why: Anchor .env to backend/ so commands work even if invoked from the repo root.
ENV_FILE_PATH = Path(__file__).resolve().parent.parent / ".env"
LOCAL_DEV_FRONTEND_ORIGIN = "http://localhost:5173"


class Settings(BaseSettings):
    """Typed environment configuration loaded once from backend/.env or host env vars."""

    model_config = SettingsConfigDict(
        env_file=ENV_FILE_PATH,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str
    JWT_SECRET: str
    FRONTEND_URL: str = LOCAL_DEV_FRONTEND_ORIGIN
    CAMPUS_TIMEZONE: str = "Asia/Kolkata"

    @field_validator("DATABASE_URL", "JWT_SECRET")
    @classmethod
    def require_non_blank_secret(cls, value: str, info) -> str:
        # Why: Fail fast at startup on empty env vars instead of falling back to an unintended DB or weak secret.
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(f"{info.field_name} must not be empty or whitespace.")
        return cleaned

    @property
    def sqlalchemy_database_url(self) -> str:
        # Why: SQLAlchemy 2.x rejects legacy `postgres://` URLs, and SQLAlchemy 2.1
        # defaults bare `postgresql://` to psycopg v3 instead of our installed psycopg2-binary.
        # Query params such as `?sslmode=require` are preserved verbatim for Neon TLS.
        url = self.DATABASE_URL.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://"):]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg2://" + url[len("postgresql://"):]
        return url

    @property
    def allowed_cors_origins(self) -> list[str]:
        # Why: Support `*` temporarily for Phase 1 Render smoke tests and comma-separated
        # explicit origins (with trailing slashes stripped) for Phase 2 Vercel lock-in.
        raw_parts = self.FRONTEND_URL.split(",")
        origins: list[str] = []
        for part in raw_parts:
            cleaned = part.strip().rstrip("/")
            if not cleaned:
                continue
            if cleaned == "*":
                return ["*"]
            if cleaned not in origins:
                origins.append(cleaned)
        return origins or [LOCAL_DEV_FRONTEND_ORIGIN]

    @property
    def cors_allow_credentials(self) -> bool:
        # Why: Browsers reject wildcard `Access-Control-Allow-Origin: *` paired with credentials.
        return self.allowed_cors_origins != ["*"]


settings = Settings()

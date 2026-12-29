from pathlib import Path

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

    @property
    def sqlalchemy_database_url(self) -> str:
        # Why: SQLAlchemy 2.x rejects legacy `postgres://` URLs, and SQLAlchemy 2.1
        # defaults bare `postgresql://` to psycopg v3 instead of our installed psycopg2-binary.
        url = self.DATABASE_URL.strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://"):]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg2://" + url[len("postgresql://"):]
        return url

    @property
    def allowed_cors_origins(self) -> list[str]:
        # Why: Browsers match CORS origins verbatim, so a trailing slash breaks requests.
        configured_origin = self.FRONTEND_URL.strip().rstrip("/")
        candidates = [configured_origin, LOCAL_DEV_FRONTEND_ORIGIN]
        origins: list[str] = []
        for origin in candidates:
            if origin and origin not in origins:
                origins.append(origin)
        return origins


settings = Settings()

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


def normalize_database_url(raw_url: str) -> str:
    """Ensure PostgreSQL URLs use the installed `psycopg` v3 SQLAlchemy dialect."""
    cleaned = raw_url.strip()
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if cleaned.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


class AppSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(_BACKEND_ENV_FILE), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    log_level: str = "INFO"
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/enku_made"
    test_database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/enku_made_test"
    secret_key: str = "change-me-in-production"
    encryption_key: str = ""
    session_cookie_name: str = "enku_session"
    csrf_cookie_name: str = "enku_csrf"
    session_ttl_days: int = 14
    frontend_url: str = "http://localhost:3000"
    backend_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:3000"
    cron_secret: str = "change-me-cron-secret"
    admin_seed_email: str = "admin@enkumade.et"
    admin_seed_password: str = ""
    storage_provider: str = "local"
    storage_cloud_name: str = ""
    storage_api_key: str = ""
    storage_api_secret: str = ""
    storage_bucket: str = ""
    mail_provider: str = "console"
    resend_api_key: str = ""
    mail_from: str = "noreply@enkumade.et"
    payment_provider: str = "mock"
    allow_mock_payment_in_production: bool = False
    payment_provider_secret: str = ""
    payment_webhook_secret: str = ""
    sentry_dsn: str = ""
    tz: str = "Africa/Addis_Ababa"

    @field_validator("database_url", "test_database_url", mode="before")
    @classmethod
    def _coerce_postgres_dialect(cls, value: object) -> object:
        if isinstance(value, str):
            return normalize_database_url(value)
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [
            origin.strip().rstrip("/")
            for origin in self.cors_origins.split(",")
            if origin.strip().rstrip("/")
        ]


@lru_cache(maxsize=1)
def get_settings() -> AppSettings:
    return AppSettings()

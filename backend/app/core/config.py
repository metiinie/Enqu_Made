from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class AppSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/enku_made"
    secret_key: str = "change-me-in-production"
    session_cookie_name: str = "enku_session"
    session_ttl_days: int = 14
    frontend_url: str = "http://localhost:3000"
    backend_url: str = "http://localhost:8000"
    cors_origins: str = "http://localhost:3000"
    cron_secret: str = "change-me-cron-secret"
    storage_provider: str = "local"
    storage_cloud_name: str = ""
    storage_api_key: str = ""
    storage_api_secret: str = ""
    storage_bucket: str = ""
    mail_provider: str = "console"
    resend_api_key: str = ""
    mail_from: str = "noreply@enkumade.et"
    payment_provider: str = "mock"
    payment_provider_secret: str = ""
    payment_webhook_secret: str = ""
    tz: str = "Africa/Addis_Ababa"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> AppSettings:
    return AppSettings()

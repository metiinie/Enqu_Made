from typing import Any
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


def validate_safe_media_url(value: str) -> str:
    """Restrict stored media URLs to http(s) origins or local public upload paths."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("URL cannot be blank")
    if cleaned.startswith("/api/v1/uploads/public/") and ".." not in cleaned:
        return cleaned
    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() in {"https", "http"} and parsed.netloc:
        return cleaned
    raise ValueError("URL must start with https://, http://, or /api/v1/uploads/public/")


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class ErrorDetail(CamelModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(CamelModel):
    error: ErrorDetail


class HealthResponse(CamelModel):
    status: str
    database: str
    timezone: str

"""HTTP cookie wrappers around `app.services.session_tokens` (`ARCHITECTURE.md` §4)."""

from fastapi import Request, Response

from app.core.config import get_settings
from app.services.session_tokens import (
    create_user_session,
    resolve_session_user,
    revoke_all_user_sessions,
    revoke_session_by_token,
)


def extract_session_cookie(request: Request) -> str | None:
    settings = get_settings()
    return request.cookies.get(settings.session_cookie_name)


def set_session_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    is_secure = settings.app_env == "production" or settings.frontend_url.startswith("https://")
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=True,
        secure=is_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    is_secure = settings.app_env == "production" or settings.frontend_url.startswith("https://")
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        httponly=True,
        secure=is_secure,
        samesite="lax",
    )


__all__ = [
    "clear_session_cookie",
    "create_user_session",
    "extract_session_cookie",
    "resolve_session_user",
    "revoke_all_user_sessions",
    "revoke_session_by_token",
    "set_session_cookie",
]

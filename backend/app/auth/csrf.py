"""CSRF protection: Origin/Referer check + double-submit token (`ARCHITECTURE.md` §4)."""

from urllib.parse import urlsplit

from fastapi import Request, Response

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError
from app.core.security import constant_time_equals, generate_token

UNSAFE_METHODS: frozenset[str] = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _extract_origin(url_value: str) -> str:
    parts = urlsplit(url_value.strip())
    if not parts.scheme or not parts.netloc:
        return ""
    return f"{parts.scheme}://{parts.netloc}".lower()


def _is_dev_loopback_origin(origin_value: str) -> bool:
    parts = urlsplit(origin_value.strip())
    return parts.scheme in {"http", "https"} and parts.hostname in {"localhost", "127.0.0.1"}


def issue_csrf_cookie(response: Response, existing_token: str | None = None) -> str:
    settings = get_settings()
    token = (
        existing_token.strip()
        if existing_token and len(existing_token.strip()) >= 16
        else generate_token(24)
    )
    is_secure = settings.app_env == "production" or settings.frontend_url.startswith("https://")
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=False,
        secure=is_secure,
        samesite="lax",
        path="/",
    )
    return token


def verify_csrf(request: Request) -> None:
    """Block cross-site mutations via Sec-Fetch-Site, Origin/Referer, and double-submit token."""
    if request.method.upper() not in UNSAFE_METHODS:
        return

    sec_fetch_site = (request.headers.get("sec-fetch-site") or "").strip().lower()
    if sec_fetch_site == "cross-site":
        raise ForbiddenError("Cross-site request blocked.", code="CSRF_FAILED")

    settings = get_settings()
    app_env = settings.app_env.strip().lower()
    is_production = app_env == "production"
    is_dev_or_test = app_env in {"development", "test"}

    allowed = {
        _extract_origin(origin)
        for origin in [
            *settings.cors_origin_list,
            settings.frontend_url,
            settings.backend_url,
            *([] if is_production else ["http://testserver"]),
        ]
        if origin
    }

    origin_header = request.headers.get("origin")
    referer_header = request.headers.get("referer")
    if origin_header:
        extracted_origin = _extract_origin(origin_header)
        if extracted_origin not in allowed and not (
            is_dev_or_test and _is_dev_loopback_origin(extracted_origin)
        ):
            raise ForbiddenError("Cross-site request blocked.", code="CSRF_FAILED")
    elif referer_header:
        extracted_ref = _extract_origin(referer_header)
        if extracted_ref not in allowed and not (
            is_dev_or_test and _is_dev_loopback_origin(extracted_ref)
        ):
            raise ForbiddenError("Cross-site request blocked.", code="CSRF_FAILED")
    elif is_production:
        raise ForbiddenError("Missing Origin header.", code="CSRF_FAILED")

    csrf_cookie = request.cookies.get(settings.csrf_cookie_name)
    csrf_header = request.headers.get("x-csrf-token")
    if is_production or csrf_cookie is not None or csrf_header is not None:
        if (
            not csrf_cookie
            or not csrf_header
            or not constant_time_equals(csrf_cookie.strip(), csrf_header.strip())
        ):
            raise ForbiddenError("Invalid or missing CSRF token.", code="CSRF_FAILED")

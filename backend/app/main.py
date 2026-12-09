import time
from collections.abc import Awaitable, Callable
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.api.router import api_router
from app.core.config import AppSettings, get_settings
from app.core.context import (
    reset_client_ip,
    reset_request_id,
    reset_user_id,
    set_client_ip,
    set_request_id,
    set_user_id,
)
from app.core.errors import (
    AppError,
    app_error_handler,
    http_exception_handler,
    request_validation_error_handler,
)
from app.core.logging import log_http_request, log_unhandled_error
from app.core.ratelimit import extract_client_ip

_PRIVATE_ROUTE_PREFIXES: tuple[str, ...] = (
    "/api/v1/auth/csrf",
    "/api/v1/auth/me",
    "/api/v1/account",
    "/api/v1/cart",
    "/api/v1/wishlist",
    "/api/v1/checkout",
    "/api/v1/seller",
    "/api/v1/sellers",
    "/api/v1/admin",
)


def validate_production_config(settings: AppSettings) -> None:
    """Fail fast on insecure defaults or dev-only providers when running in production."""
    if settings.app_env.strip().lower() != "production":
        return
    if (
        not settings.secret_key
        or settings.secret_key == "change-me-in-production"
        or len(settings.secret_key.strip()) < 16
    ):
        raise RuntimeError("SECRET_KEY must be set to a strong secret (>=16 chars) in production.")
    if (
        not settings.cron_secret
        or settings.cron_secret == "change-me-cron-secret"
        or len(settings.cron_secret.strip()) < 16
    ):
        raise RuntimeError("CRON_SECRET must be set to a strong secret (>=16 chars) in production.")
    if not settings.encryption_key or len(settings.encryption_key.strip()) < 16:
        raise RuntimeError("ENCRYPTION_KEY must be configured (>=16 chars) in production.")
    pay_name = settings.payment_provider.strip().lower()
    if pay_name == "mock" and not settings.allow_mock_payment_in_production:
        raise RuntimeError(
            "PAYMENT_PROVIDER cannot be 'mock' in production unless "
            "ALLOW_MOCK_PAYMENT_IN_PRODUCTION=true."
        )
    if pay_name == "chapa" and (
        not settings.payment_provider_secret.strip() or not settings.payment_webhook_secret.strip()
    ):
        raise RuntimeError(
            "PAYMENT_PROVIDER_SECRET and PAYMENT_WEBHOOK_SECRET are required for Chapa."
        )
    if settings.mail_provider.strip().lower() == "resend" and not settings.resend_api_key.strip():
        raise RuntimeError("RESEND_API_KEY is required when MAIL_PROVIDER=resend.")
    if settings.storage_provider.strip().lower() == "cloudinary" and (
        not settings.storage_cloud_name.strip()
        or not settings.storage_api_key.strip()
        or not settings.storage_api_secret.strip()
    ):
        raise RuntimeError(
            "Cloudinary requires STORAGE_CLOUD_NAME, STORAGE_API_KEY, and STORAGE_API_SECRET."
        )


def _resolve_client_ip(request: Request) -> str | None:
    return extract_client_ip(request)


def create_app() -> FastAPI:
    settings = get_settings()
    validate_production_config(settings)
    app = FastAPI(
        title="Enku Made API",
        version="0.2.0",
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url="/redoc" if settings.app_env != "production" else None,
        openapi_url="/api/v1/openapi.json" if settings.app_env != "production" else None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Content-Type",
            "X-CSRF-Token",
            "X-Cron-Secret",
            "Idempotency-Key",
            "X-Request-ID",
        ],
        expose_headers=["X-Request-ID", "Retry-After"],
    )

    @app.middleware("http")
    async def request_context_and_security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        started = time.perf_counter()
        incoming_req_id = request.headers.get("x-request-id") or str(uuid4())
        req_token = set_request_id(incoming_req_id)
        ip_token = set_client_ip(_resolve_client_ip(request))
        user_token = set_user_id(None)
        active_req_id = incoming_req_id.strip()[:128] or str(uuid4())
        try:
            try:
                response = await call_next(request)
            except Exception as exc:
                elapsed_ms = (time.perf_counter() - started) * 1000.0
                log_unhandled_error(
                    method=request.method,
                    path=request.url.path,
                    error_type=type(exc).__name__,
                    duration_ms=elapsed_ms,
                )
                response = JSONResponse(
                    status_code=500,
                    content={
                        "error": {
                            "code": "INTERNAL_ERROR",
                            "message": "An unexpected server error occurred.",
                            "details": None,
                            "requestId": active_req_id,
                        }
                    },
                )

            elapsed_ms = (time.perf_counter() - started) * 1000.0
            response.headers["X-Request-ID"] = active_req_id
            if (
                request.cookies.get(settings.session_cookie_name)
                or request.method.upper() != "GET"
                or request.url.path.startswith(_PRIVATE_ROUTE_PREFIXES)
            ):
                response.headers.setdefault("Cache-Control", "private, no-store")
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
            response.headers.setdefault(
                "Permissions-Policy",
                "camera=(), microphone=(), geolocation=(), payment=()",
            )
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
            )
            if settings.app_env == "production":
                response.headers.setdefault(
                    "Strict-Transport-Security",
                    "max-age=31536000; includeSubDomains",
                )
            log_http_request(
                method=request.method,
                route=request.url.path,
                status=response.status_code,
                duration_ms=elapsed_ms,
                request_id=active_req_id,
            )
            return response
        finally:
            reset_user_id(user_token)
            reset_client_ip(ip_token)
            reset_request_id(req_token)

    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(RequestValidationError, request_validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.include_router(api_router)
    return app


app = create_app()

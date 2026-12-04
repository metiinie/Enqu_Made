"""Domain exception re-exports and unified `/api/v1` FastAPI error handlers (`docs/API.md` §1)."""

from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.context import get_request_id
from app.core.exceptions import (
    AppError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ProviderAppError,
    UnauthorizedError,
    ValidationAppError,
    assert_owns,
)


async def app_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, AppError)
    error_obj: dict[str, Any] = {
        "code": exc.code,
        "message": exc.message,
        "details": exc.details,
        "requestId": get_request_id(),
    }
    if exc.fields is not None:
        error_obj["fields"] = exc.fields
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": error_obj},
        headers=exc.headers,
    )


async def request_validation_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    errors = exc.errors()
    first_msg = "Invalid request payload."
    fields_map: dict[str, list[str]] = {}
    if errors:
        loc = ".".join(str(part) for part in errors[0].get("loc", ()) if part != "body")
        msg = str(errors[0].get("msg", "Invalid value"))
        first_msg = f"{loc}: {msg}" if loc else msg

    clean_details = []
    for err in errors:
        raw_loc = list(err.get("loc", ()))
        field_key = ".".join(str(part) for part in raw_loc if part != "body") or "body"
        msg_str = str(err.get("msg", "Invalid value"))
        fields_map.setdefault(field_key, []).append(msg_str)
        clean_details.append(
            {
                "loc": raw_loc,
                "msg": msg_str,
                "type": str(err.get("type", "")),
            }
        )

    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": first_msg,
                "fields": fields_map,
                "details": clean_details,
                "requestId": get_request_id(),
            }
        },
    )


async def http_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    code_by_status = {
        400: "BAD_REQUEST",
        401: "UNAUTHENTICATED",
        403: "FORBIDDEN",
        404: "NOT_FOUND",
        405: "METHOD_NOT_ALLOWED",
        409: "ALREADY_EXISTS",
        429: "RATE_LIMITED",
    }
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": code_by_status.get(exc.status_code, "HTTP_ERROR"),
                "message": str(exc.detail),
                "details": None,
                "requestId": get_request_id(),
            }
        },
        headers=exc.headers,
    )


__all__ = [
    "AppError",
    "ConflictError",
    "ForbiddenError",
    "NotFoundError",
    "ProviderAppError",
    "UnauthorizedError",
    "ValidationAppError",
    "app_error_handler",
    "assert_owns",
    "http_exception_handler",
    "request_validation_error_handler",
]

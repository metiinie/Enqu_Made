"""Domain exception hierarchy and unified `/api/v1` error envelope (`docs/API.md` §1)."""

from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.context import get_request_id


class AppError(Exception):
    status_code: int = 400
    code: str = "BAD_REQUEST"

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: Any = None,
        fields: dict[str, list[str]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details
        self.fields = fields
        self.headers = headers


class NotFoundError(AppError):
    status_code = 404
    code = "NOT_FOUND"


class ConflictError(AppError):
    status_code = 409
    code = "ALREADY_EXISTS"


class UnauthorizedError(AppError):
    status_code = 401
    code = "UNAUTHENTICATED"


class ForbiddenError(AppError):
    status_code = 403
    code = "FORBIDDEN"


class ValidationAppError(AppError):
    status_code = 422
    code = "VALIDATION_ERROR"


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

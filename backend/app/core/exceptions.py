"""Pure FastAPI-free domain exception hierarchy and ownership guard (`ARCHITECTURE.md` §3).

Imported by `app/services/*` so service modules never import FastAPI directly or transitively.
"""

from typing import Any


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
        persist_changes: bool = False,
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
        self.persist_changes = persist_changes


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


class ProviderAppError(AppError):
    status_code = 502
    code = "PROVIDER_ERROR"


def assert_owns(
    resource_owner_id: str,
    actor_owner_id: str,
    resource_name: str = "resource",
) -> None:
    """Verify ownership; cross-tenant access returns 404 so existence is not leaked (v2)."""
    if resource_owner_id != actor_owner_id:
        raise NotFoundError(f"{resource_name.capitalize()} not found.")

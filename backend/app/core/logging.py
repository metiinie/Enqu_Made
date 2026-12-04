"""Structured JSON logging without PII or secrets (`ARCHITECTURE.md` §8 & §13)."""

import json
import logging
from datetime import UTC, datetime

from app.core.context import get_request_id, get_user_id

_logger = logging.getLogger("enku_made")


def mask_email(email: str | None) -> str | None:
    if not email or "@" not in email:
        return None
    local, domain = email.strip().split("@", 1)
    prefix = local[0] if local else "*"
    return f"{prefix}***@{domain}"


def mask_phone(phone: str | None) -> str | None:
    if not phone:
        return None
    cleaned = phone.strip()
    if len(cleaned) <= 4:
        return "****"
    return f"***{cleaned[-4:]}"


def log_http_request(
    *,
    method: str,
    route: str,
    status: int,
    duration_ms: float,
    request_id: str | None = None,
    user_id: str | None = None,
) -> None:
    record = {
        "ts": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "level": "ERROR" if status >= 500 else "INFO",
        "requestId": request_id or get_request_id(),
        "userId": user_id if user_id is not None else get_user_id(),
        "route": f"{method} {route}",
        "status": status,
        "durationMs": round(duration_ms, 2),
        "event": "http.request",
    }
    _logger.info(json.dumps(record, separators=(",", ":")))


def log_unhandled_error(
    *,
    method: str,
    path: str,
    error_type: str,
    duration_ms: float = 0.0,
) -> None:
    record = {
        "ts": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "level": "ERROR",
        "requestId": get_request_id(),
        "userId": get_user_id(),
        "route": f"{method} {path}",
        "status": 500,
        "durationMs": round(duration_ms, 2),
        "event": "unhandled_exception",
        "errorType": error_type,
    }
    _logger.error(json.dumps(record, separators=(",", ":")))


def log_outbox_failure_alert(*, outbox_id: str, template: str, attempts: int) -> None:
    record = {
        "ts": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "level": "ERROR",
        "requestId": get_request_id(),
        "userId": None,
        "route": "job:send_emails",
        "status": 502,
        "durationMs": 0.0,
        "event": "email_outbox.permanently_failed",
        "outboxId": outbox_id,
        "template": template,
        "attempts": attempts,
    }
    _logger.error(json.dumps(record, separators=(",", ":")))

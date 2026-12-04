"""Structured JSON error logging without PII or secrets (`ARCHITECTURE.md` §8)."""

import json
import logging
from datetime import UTC, datetime

_logger = logging.getLogger("enku_made")


def log_unhandled_error(*, method: str, path: str, error_type: str) -> None:
    record = {
        "timestamp": datetime.now(UTC).isoformat(),
        "level": "ERROR",
        "event": "unhandled_exception",
        "method": method,
        "path": path,
        "errorType": error_type,
    }
    _logger.error(json.dumps(record, separators=(",", ":")))

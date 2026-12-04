"""Database-backed fixed-window rate limiter (`rate_limit_counters`, `ARCHITECTURE.md` §1 & §4)."""

import math
import time
from collections.abc import Callable
from datetime import UTC, datetime
from threading import Lock

import sqlalchemy as sa
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.db.session import get_db
from app.models.platform import RateLimitCounter

_reset_epoch_lock = Lock()
_reset_generation: int = 0


def reset_rate_limits() -> None:
    """Advance test generation prefix so isolated unit tests start with clean counters."""
    global _reset_generation
    with _reset_epoch_lock:
        _reset_generation += 1


def _current_generation() -> int:
    with _reset_epoch_lock:
        return _reset_generation


def check_db_rate_limit(
    db: Session,
    *,
    key: str,
    limit: int,
    window_seconds: int,
) -> None:
    now_epoch = int(time.time())
    bucket_epoch = (now_epoch // window_seconds) * window_seconds
    retry_after = max(1, int(math.ceil((bucket_epoch + window_seconds) - time.time())))
    window_dt = datetime.fromtimestamp(bucket_epoch, tz=UTC)
    scoped_key = f"g{_current_generation()}:{key}"[:200]

    row = db.execute(
        sa.select(RateLimitCounter).where(
            RateLimitCounter.key == scoped_key,
            RateLimitCounter.window_start == window_dt,
        )
    ).scalar_one_or_none()

    if row is None:
        db.add(RateLimitCounter(key=scoped_key, window_start=window_dt, count=1))
        db.commit()
        return

    if row.count >= limit:
        raise AppError(
            "Too many requests. Please wait before trying again.",
            code="RATE_LIMITED",
            status_code=429,
            headers={"Retry-After": str(retry_after)},
        )

    row.count += 1
    db.commit()


def rate_limit(bucket: str, *, limit: int, window_seconds: int) -> Callable[..., None]:
    def _dependency(request: Request, db: Session = Depends(get_db)) -> None:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            client_ip = forwarded.split(",")[0].strip()
        elif request.client is not None:
            client_ip = request.client.host
        else:
            client_ip = "unknown"
        check_db_rate_limit(
            db,
            key=f"{bucket}:{client_ip}",
            limit=limit,
            window_seconds=window_seconds,
        )

    return _dependency

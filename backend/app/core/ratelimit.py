"""Database-backed fixed-window rate limiter (`rate_limit_counters`, `ARCHITECTURE.md` §1 & §4)."""

import ipaddress
import math
import time
from collections.abc import Callable
from datetime import UTC, datetime
from threading import Lock

import sqlalchemy as sa
from fastapi import Depends, Request
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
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


_TRUSTED_PROXY_NETS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("169.254.0.0/16"),
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
    ipaddress.ip_network("fe80::/10"),
)


def _is_trusted_proxy_peer(host: str | None) -> bool:
    if not host:
        return True
    cleaned = host.strip()
    if cleaned in {"testclient", "localhost"}:
        return True
    try:
        addr = ipaddress.ip_address(cleaned)
        return any(addr in net for net in _TRUSTED_PROXY_NETS)
    except ValueError:
        return False


def extract_client_ip(request: Request) -> str | None:
    """Resolve client IP without trusting spoofable leftmost X-Forwarded-For hops."""
    peer_host = request.client.host if request.client is not None else None
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded and _is_trusted_proxy_peer(peer_host):
        parts = [part.strip() for part in forwarded.split(",") if part.strip()]
        if parts:
            return parts[-1][:64]
    if peer_host:
        return peer_host[:64]
    return None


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

    insert_fn = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    upsert_stmt = (
        insert_fn(RateLimitCounter)
        .values(key=scoped_key, window_start=window_dt, count=1)
        .on_conflict_do_update(
            index_elements=[RateLimitCounter.key, RateLimitCounter.window_start],
            set_={
                "count": sa.case(
                    (RateLimitCounter.count <= limit, RateLimitCounter.count + 1),
                    else_=RateLimitCounter.count,
                )
            },
        )
        .returning(RateLimitCounter.count)
    )
    current_count = int(db.execute(upsert_stmt).scalar_one())
    db.commit()

    if current_count > limit:
        raise AppError(
            "Too many requests. Please wait before trying again.",
            code="RATE_LIMITED",
            status_code=429,
            headers={"Retry-After": str(retry_after)},
        )


def rate_limit(bucket: str, *, limit: int, window_seconds: int) -> Callable[..., None]:
    def _dependency(request: Request, db: Session = Depends(get_db)) -> None:
        client_ip = extract_client_ip(request) or "unknown"
        check_db_rate_limit(
            db,
            key=f"{bucket}:{client_ip}",
            limit=limit,
            window_seconds=window_seconds,
        )

    return _dependency

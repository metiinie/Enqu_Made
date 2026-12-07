"""Database-backed fixed-window rate limiter (`rate_limit_counters`, `ARCHITECTURE.md` §1 & §4)."""

import hashlib
import ipaddress
import json
import math
import time
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from threading import Lock

import sqlalchemy as sa
from fastapi import Depends, Request
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.dates import coerce_utc, now_utc
from app.core.errors import AppError
from app.core.security import hash_token
from app.db.session import get_db
from app.models.platform import RateLimitCounter
from app.models.user import UserSession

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


def _resolve_session_user_id(request: Request, db: Session) -> str | None:
    cookie_name = get_settings().session_cookie_name
    raw_token = request.cookies.get(cookie_name)
    if not raw_token:
        return None
    token_hash = hash_token(raw_token)
    row = db.execute(
        sa.select(UserSession.user_id, UserSession.expires_at).where(
            UserSession.token_hash == token_hash
        )
    ).one_or_none()
    if row is None:
        return None
    user_id, expires_at = row
    if coerce_utc(expires_at) <= now_utc():
        return None
    return str(user_id)


async def _resolve_email_identity_key(request: Request) -> str | None:
    content_type = request.headers.get("content-type", "").lower()
    if not content_type.startswith("application/json"):
        return None
    try:
        body_bytes = await request.body()
    except Exception:
        return None
    if not body_bytes or len(body_bytes) > 65_536:
        return None
    try:
        payload = json.loads(body_bytes)
    except (ValueError, TypeError):
        return None
    if not isinstance(payload, dict):
        return None
    raw_email = payload.get("email")
    if not isinstance(raw_email, str):
        return None
    normalized = raw_email.strip().lower()
    if not normalized:
        return None
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:24]
    return f"email:{digest}"


def rate_limit(
    bucket: str,
    *,
    limit: int,
    window_seconds: int,
    key_by_email: bool = False,
    key_by_user: bool = False,
) -> Callable[..., Awaitable[None]]:
    async def _dependency(request: Request, db: Session = Depends(get_db)) -> None:
        client_ip = extract_client_ip(request) or "unknown"
        identity_key: str | None = None

        if key_by_user:
            user_id = _resolve_session_user_id(request, db)
            if user_id is not None:
                identity_key = f"user:{user_id}"

        if identity_key is None and key_by_email:
            identity_key = await _resolve_email_identity_key(request)

        if identity_key is not None:
            check_db_rate_limit(
                db,
                key=f"{bucket}:{identity_key}",
                limit=limit,
                window_seconds=window_seconds,
            )
            check_db_rate_limit(
                db,
                key=f"{bucket}:ip:{client_ip}",
                limit=limit * 2,
                window_seconds=window_seconds,
            )
        else:
            check_db_rate_limit(
                db,
                key=f"{bucket}:ip:{client_ip}",
                limit=limit,
                window_seconds=window_seconds,
            )

    return _dependency

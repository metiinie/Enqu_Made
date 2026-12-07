"""Lightweight thread-safe short-TTL cache for public read endpoints on PostgreSQL.

Active strictly on non-test PostgreSQL runtimes so in-memory SQLite and `APP_ENV=test`
suites that mutate ORM rows directly always observe immediate uncached state, while
production/dev remote PostgreSQL (e.g. Neon) avoids repeating multi-query read waterfalls
on every tab switch. Explicitly invalidated on domain mutations.
"""

from collections.abc import Callable
from threading import Lock
from time import monotonic

from sqlalchemy.orm import Session

from app.core.config import get_settings

_MAX_ENTRIES = 256
_MAX_TTL_SECONDS = 15.0
_lock = Lock()
_store: dict[str, tuple[float, object]] = {}


def is_public_cache_enabled(db: Session) -> bool:
    if get_settings().app_env.strip().lower() == "test":
        return False
    return db.get_bind().dialect.name == "postgresql"


def cached_public_read[T](
    db: Session,
    key: str,
    loader: Callable[[], T],
    *,
    ttl_seconds: float = 10.0,
) -> T:
    if not is_public_cache_enabled(db):
        return loader()

    effective_ttl = min(max(0.0, float(ttl_seconds)), _MAX_TTL_SECONDS)
    now = monotonic()
    with _lock:
        hit = _store.get(key)
        if hit is not None:
            if hit[0] > now:
                return hit[1]  # type: ignore[return-value]
            _store.pop(key, None)

    computed = loader()

    with _lock:
        if len(_store) >= _MAX_ENTRIES:
            expired = [k for k, (exp, _) in _store.items() if exp <= now]
            for k in expired:
                _store.pop(k, None)
            if len(_store) >= _MAX_ENTRIES:
                _store.pop(next(iter(_store)), None)
        _store[key] = (now + effective_ttl, computed)

    return computed


def invalidate_public_cache(prefix: str | None = None) -> None:
    with _lock:
        if prefix is None:
            _store.clear()
            return
        keys = [k for k in _store if k.startswith(prefix)]
        for k in keys:
            _store.pop(k, None)

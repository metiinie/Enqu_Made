from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings, normalize_database_url
from app.core.exceptions import AppError


def build_engine(raw_url: str) -> Engine:
    url = normalize_database_url(raw_url)
    kwargs: dict[str, Any] = {
        "pool_pre_ping": True,
        "future": True,
    }
    if url.startswith("postgresql"):
        # Tuned for Neon Serverless Postgres & `-pooler` (PgBouncer transaction pooling):
        # - `prepare_threshold=None` disables server-side prepared statements across pooled sessions
        # - `pool_recycle=240` recycles sockets before Neon's 5-minute idle compute suspend
        kwargs["pool_recycle"] = 240
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10
        kwargs["connect_args"] = {
            "prepare_threshold": None,
            "connect_timeout": 15,
        }
    return create_engine(url, **kwargs)


_settings = get_settings()
engine = build_engine(_settings.database_url)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def unit_of_work(factory: sessionmaker[Session]) -> Generator[Session, None, None]:
    """One DB transaction per request (`ARCHITECTURE.md` §3 & §14 A2).

    Commits on clean completion (or when a domain `AppError` explicitly sets
    `persist_changes=True`, such as flagging a payment mismatch as `FAILED`),
    and rolls back on all other exceptions.
    """
    db = factory()
    try:
        yield db
        db.commit()
    except AppError as exc:
        if exc.persist_changes:
            db.commit()
        else:
            db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def get_db() -> Generator[Session, None, None]:
    yield from unit_of_work(SessionLocal)

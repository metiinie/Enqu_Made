"""PostgreSQL integration test helpers (`REQUIRE_POSTGRES_TESTS`, Alembic, truncation)."""

import os
import re
from pathlib import Path

import psycopg
import sqlalchemy as sa
from alembic import command
from alembic.config import Config
from sqlalchemy import Engine

from app.core.config import normalize_database_url

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_VALID_DB_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_MIGRATED_URLS: set[str] = set()


def is_postgres_tests_required() -> bool:
    """Return True when CI or caller requires real PostgreSQL integration runs."""
    return os.getenv("REQUIRE_POSTGRES_TESTS", "").strip().lower() in {"1", "true", "yes"}


def ensure_postgres_database(raw_url: str) -> bool:
    """Ensure the target PostgreSQL database exists and is reachable.

    Returns False only when the PostgreSQL server itself cannot be reached.
    """
    normalized = normalize_database_url(raw_url)
    if not normalized.startswith("postgresql"):
        return False

    url_obj = sa.engine.make_url(normalized)
    db_name = url_obj.database
    if not db_name or not _VALID_DB_NAME_RE.match(db_name):
        raise ValueError(f"Unsupported PostgreSQL test database name: {db_name!r}")

    direct_dsn = url_obj.set(drivername="postgresql").render_as_string(hide_password=False)
    try:
        with psycopg.connect(direct_dsn, connect_timeout=3) as conn:
            conn.execute("SELECT 1")
        return True
    except psycopg.OperationalError as exc:
        if f'database "{db_name}" does not exist' not in str(exc):
            return False

    admin_dsn = (
        url_obj.set(drivername="postgresql", database="postgres").render_as_string(
            hide_password=False
        )
    )
    try:
        with psycopg.connect(admin_dsn, connect_timeout=3, autocommit=True) as conn:
            exists = conn.execute(
                "SELECT 1 FROM pg_database WHERE datname = %s",
                (db_name,),
            ).fetchone()
            if exists is None:
                conn.execute(f'CREATE DATABASE "{db_name}"')
        with psycopg.connect(direct_dsn, connect_timeout=3) as conn:
            conn.execute("SELECT 1")
        return True
    except psycopg.OperationalError:
        return False


def ensure_alembic_upgraded(raw_url: str) -> None:
    """Run `alembic upgrade head` once per test database URL."""
    normalized = normalize_database_url(raw_url)
    if normalized in _MIGRATED_URLS:
        return
    cfg = Config(str(_BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", normalized)
    command.upgrade(cfg, "head")
    _MIGRATED_URLS.add(normalized)


def truncate_postgres_tables(engine: Engine) -> None:
    """Truncate all application tables cleanly while preserving append-only triggers."""
    inspector = sa.inspect(engine)
    tables = [name for name in inspector.get_table_names() if name != "alembic_version"]
    if not tables:
        return
    quoted = ", ".join(f'"{name}"' for name in tables)
    with engine.begin() as conn:
        conn.execute(sa.text(f"TRUNCATE TABLE {quoted} RESTART IDENTITY CASCADE"))

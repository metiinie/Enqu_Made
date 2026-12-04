"""PostgreSQL transaction-scoped advisory-lock wrapper for jobs (`ARCHITECTURE.md` §11).

Uses `pg_try_advisory_xact_lock` so locks work safely through Neon's `-pooler`
(PgBouncer transaction pooling) and automatically release on commit/rollback.
"""

from collections.abc import Callable

import sqlalchemy as sa
from sqlalchemy.orm import Session


def run_with_advisory_lock[T](
    db: Session, lock_id: int, fn: Callable[[Session], T], default: T
) -> T:
    is_pg = db.get_bind().dialect.name == "postgresql"
    if not is_pg:
        return fn(db)

    acquired = bool(
        db.execute(
            sa.text("SELECT pg_try_advisory_xact_lock(:lock_id)"),
            {"lock_id": lock_id},
        ).scalar()
    )
    if not acquired:
        return default
    return fn(db)

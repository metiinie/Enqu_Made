"""CLI & cron job: purge expired sessions, auth tokens, and old rate-limit counters."""

from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.dates import now_utc
from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.models.platform import RateLimitCounter
from app.models.user import EmailVerificationToken, PasswordResetToken, UserSession


def _purge_expired(db: Session) -> int:
    now = now_utc()
    rl_cutoff = now - timedelta(hours=24)

    r1 = db.execute(
        sa.delete(UserSession).where(
            sa.or_(UserSession.expires_at <= now, UserSession.revoked_at.is_not(None))
        )
    )
    r2 = db.execute(
        sa.delete(PasswordResetToken).where(
            sa.or_(PasswordResetToken.expires_at <= now, PasswordResetToken.used_at.is_not(None))
        )
    )
    r3 = db.execute(
        sa.delete(EmailVerificationToken).where(
            sa.or_(
                EmailVerificationToken.expires_at <= now,
                EmailVerificationToken.used_at.is_not(None),
            )
        )
    )
    r4 = db.execute(sa.delete(RateLimitCounter).where(RateLimitCounter.window_start <= rl_cutoff))
    db.commit()
    return int(
        (r1.rowcount or 0)  # type: ignore[attr-defined]
        + (r2.rowcount or 0)  # type: ignore[attr-defined]
        + (r3.rowcount or 0)  # type: ignore[attr-defined]
        + (r4.rowcount or 0)  # type: ignore[attr-defined]
    )


def run_job(db: Session) -> int:
    return run_with_advisory_lock(db, 901_006, _purge_expired, 0)


def main() -> None:
    with SessionLocal() as db:
        processed = run_job(db)
    print(f"purge_sessions: processed={processed}")


if __name__ == "__main__":
    main()

"""CLI & cron job: send queued `email_outbox` rows (`app.jobs.send_emails`, AT-24)."""

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.providers.mail import get_mailer
from app.services.emails import process_pending_emails


def run_job(db: Session) -> int:
    mailer = get_mailer()
    return run_with_advisory_lock(
        db,
        901_004,
        lambda s: process_pending_emails(s, mailer=mailer),
        0,
    )


def main() -> None:
    with SessionLocal() as db:
        processed = run_job(db)
    print(f"send_emails: processed={processed}")


if __name__ == "__main__":
    main()

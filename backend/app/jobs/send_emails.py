"""CLI & cron job: send queued `email_outbox` rows (`app.jobs.send_emails`, AT-24)."""

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.providers.mail import get_mailer
from app.services.emails import process_pending_emails


def _send_and_commit(db: Session) -> int:
    mailer = get_mailer()
    processed = process_pending_emails(db, mailer=mailer)
    db.commit()
    return processed


def run_job(db: Session) -> int:
    return run_with_advisory_lock(db, 901_004, _send_and_commit, 0)


def main() -> None:
    with SessionLocal() as db:
        processed = run_job(db)
    print(f"send_emails: processed={processed}")


if __name__ == "__main__":
    main()

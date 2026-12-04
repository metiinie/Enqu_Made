"""CLI & cron job: expire overdue `PENDING_PAYMENT` reservations (`expire_reservations`)."""

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.services.inventory import expire_stale_reservations


def run_job(db: Session) -> int:
    return run_with_advisory_lock(db, 901_001, expire_stale_reservations, 0)


def main() -> None:
    with SessionLocal() as db:
        processed = run_job(db)
    print(f"expire_reservations: processed={processed}")


if __name__ == "__main__":
    main()

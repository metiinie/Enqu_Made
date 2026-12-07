"""CLI & cron job: cancel and refund shipments past `fulfilment.acceptWithinHours` (`AT-20`)."""

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.providers.payments import get_payment_provider_by_name
from app.services.fulfilment import expire_unaccepted_shipments


def _expire_unaccepted_and_commit(db: Session) -> int:
    processed = expire_unaccepted_shipments(
        db,
        resolve_provider=get_payment_provider_by_name,
    )
    db.commit()
    return processed


def run_job(db: Session) -> int:
    return run_with_advisory_lock(db, 901_002, _expire_unaccepted_and_commit, 0)


def main() -> None:
    with SessionLocal() as db:
        processed = run_job(db)
    print(f"expire_unaccepted: processed={processed}")


if __name__ == "__main__":
    main()

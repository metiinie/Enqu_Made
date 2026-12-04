"""CLI & cron job: re-verify `PENDING` / stale `INITIATED` payments (`reconcile_payments`)."""

from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.dates import now_utc
from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.models.commerce import Payment
from app.models.enums import PaymentStatus
from app.providers.mail import get_mailer
from app.providers.payments import get_payment_provider_by_name
from app.services.payments import confirm_payment


def _reconcile_pending(db: Session) -> int:
    cutoff = now_utc() - timedelta(minutes=2)
    rows = list(
        db.execute(
            sa.select(Payment)
            .where(
                sa.or_(
                    Payment.status == PaymentStatus.PENDING,
                    sa.and_(
                        Payment.status == PaymentStatus.INITIATED,
                        Payment.created_at <= cutoff,
                    ),
                )
            )
            .order_by(Payment.created_at.asc())
            .limit(50)
        )
        .scalars()
        .all()
    )
    tx_refs_and_providers = [(pay.tx_ref, pay.provider) for pay in rows]
    mailer = get_mailer()
    processed = 0
    for tx_ref, provider_name in tx_refs_and_providers:
        try:
            with db.begin_nested():
                provider = get_payment_provider_by_name(provider_name)
                confirm_payment(db, tx_ref=tx_ref, provider=provider, mailer=mailer)
            processed += 1
        except Exception:
            continue
    db.commit()
    return processed


def run_job(db: Session) -> int:
    return run_with_advisory_lock(db, 901_003, _reconcile_pending, 0)


def main() -> None:
    with SessionLocal() as db:
        processed = run_job(db)
    print(f"reconcile_payments: processed={processed}")


if __name__ == "__main__":
    main()

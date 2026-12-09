"""CLI & cron job: re-verify `PENDING` / stale `INITIATED` payments (`reconcile_payments`)."""

import logging
from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.dates import now_utc
from app.core.errors import AppError
from app.db.session import SessionLocal
from app.jobs import run_with_advisory_lock
from app.models.commerce import Order, Payment
from app.models.enums import OrderStatus, PaymentStatus
from app.providers.mail import get_mailer
from app.providers.payments import get_payment_provider_by_name, mock_payment_provider
from app.services.payments import confirm_payment

logger = logging.getLogger("app.jobs.reconcile_payments")


def _reconcile_pending(db: Session) -> int:
    cutoff = now_utc() - timedelta(minutes=2)
    rows = list(
        db.execute(
            sa.select(Payment)
            .join(Order, Payment.order_id == Order.id)
            .where(
                Order.status == OrderStatus.PENDING_PAYMENT,
                sa.or_(
                    Payment.status == PaymentStatus.PENDING,
                    sa.and_(
                        Payment.status == PaymentStatus.INITIATED,
                        Payment.created_at <= cutoff,
                    ),
                ),
            )
            .order_by(Payment.created_at.asc())
            .limit(50)
        )
        .scalars()
        .all()
    )
    payment_snapshots = [
        (pay.tx_ref, pay.provider, pay.order_id, pay.amount_minor, pay.currency, pay.provider_ref)
        for pay in rows
    ]
    mailer = get_mailer()
    processed = 0
    for tx_ref, provider_name, order_id, amount_minor, currency, provider_ref in payment_snapshots:
        persisted_terminal_error = False
        try:
            with db.begin_nested():
                try:
                    provider = get_payment_provider_by_name(provider_name)
                    if provider is mock_payment_provider:
                        mock_payment_provider.ensure_pending_record(
                            tx_ref,
                            order_id=order_id,
                            amount_minor=amount_minor,
                            currency=currency,
                            provider_ref=provider_ref,
                        )
                    confirm_payment(db, tx_ref=tx_ref, provider=provider, mailer=mailer)
                except AppError as exc:
                    if not exc.persist_changes:
                        raise
                    persisted_terminal_error = True
                    logger.warning(
                        "reconcile_payments terminal error persisted: tx_ref=%s code=%s",
                        tx_ref,
                        exc.code,
                    )
            if not persisted_terminal_error:
                processed += 1
        except Exception as exc:
            logger.warning(
                "reconcile_payments skipped tx_ref=%s error=%s",
                tx_ref,
                type(exc).__name__,
            )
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

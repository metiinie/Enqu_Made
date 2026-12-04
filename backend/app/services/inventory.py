"""Atomic stock reservation, release, and stale-reservation expiry (`docs/BUSINESS_RULES.md` §3)."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.orm import Session, selectinload

from app.core.cache import invalidate_public_cache
from app.core.dates import now_utc
from app.core.exceptions import ConflictError
from app.models.catalogue import Product
from app.models.commerce import Order, OrderEvent, OrderItem
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    ProductStatus,
    ShipmentStatus,
)
from app.services.emails import enqueue_email


def reserve_stock_atomic(
    db: Session,
    *,
    product_id: str,
    quantity: int,
    product_title: str,
) -> None:
    """Decrement stock atomically using a single conditional UPDATE."""
    stmt = (
        sa.update(Product)
        .where(
            Product.id == product_id,
            Product.status == ProductStatus.PUBLISHED,
            Product.deleted_at.is_(None),
            Product.stock >= quantity,
        )
        .values(stock=Product.stock - quantity)
    )
    result = db.execute(stmt)
    if (result.rowcount or 0) != 1:  # type: ignore[attr-defined]
        raise ConflictError(
            f"Only limited stock remains for '{product_title}'.",
            code="STOCK_INSUFFICIENT",
        )
    invalidate_public_cache()


def release_reserved_stock(db: Session, items: Sequence[OrderItem]) -> None:
    """Return reserved units idempotently when an unpaid or pre-dispatch item is cancelled."""
    released_any = False
    for item in sorted(items, key=lambda it: (it.product_id, it.id)):
        if item.status == ItemStatus.CANCELLED:
            continue
        restock_qty = item.quantity - item.refunded_quantity
        if restock_qty > 0:
            db.execute(
                sa.update(Product)
                .where(Product.id == item.product_id)
                .values(stock=Product.stock + restock_qty)
            )
            released_any = True
    if released_any:
        invalidate_public_cache()


def expire_stale_reservations(db: Session) -> int:
    """Mark overdue PENDING_PAYMENT orders EXPIRED and restock reserved units idempotently."""
    now = now_utc()
    is_pg = db.get_bind().dialect.name == "postgresql"
    stmt = (
        sa.select(Order)
        .options(
            selectinload(Order.customer),
            selectinload(Order.items),
            selectinload(Order.payments),
            selectinload(Order.shipments),
        )
        .where(
            Order.status == OrderStatus.PENDING_PAYMENT,
            Order.reserved_until.is_not(None),
            Order.reserved_until <= now,
        )
    )
    if is_pg:
        stmt = stmt.with_for_update(skip_locked=True)

    stale_orders = list(db.execute(stmt).scalars().unique().all())
    if not stale_orders:
        return 0

    for order in stale_orders:
        release_reserved_stock(db, order.items)
        order.status = OrderStatus.EXPIRED
        order.payment_status = PaymentStatus.FAILED
        order.cancelled_at = now
        order.cancel_reason = "Reservation window expired before payment."
        for item in order.items:
            if item.status == ItemStatus.PENDING:
                item.status = ItemStatus.CANCELLED
        for payment in order.payments:
            if payment.status in {PaymentStatus.INITIATED, PaymentStatus.PENDING}:
                payment.status = PaymentStatus.FAILED
        for shipment in order.shipments:
            if shipment.status == ShipmentStatus.PENDING:
                shipment.status = ShipmentStatus.CANCELLED
                shipment.cancelled_at = now
        db.add(
            OrderEvent(
                order_id=order.id,
                type=OrderEventType.ORDER_EXPIRED,
                from_status=OrderStatus.PENDING_PAYMENT.value,
                to_status=OrderStatus.EXPIRED.value,
                actor_id=None,
                actor_role="SYSTEM",
                note="Stock reservation expired before payment.",
            )
        )
        enqueue_email(
            db,
            to_email=order.customer.email,
            subject=f"Order {order.order_number} expired before payment",
            template="order.expired",
            body_text=(
                f"Hello {order.customer.name},\n\n"
                f"Your unpaid reservation for order {order.order_number} expired and reserved "
                "items have been returned to stock.\n"
            ),
            payload={"orderId": order.id, "orderNumber": order.order_number},
        )

    db.flush()
    return len(stale_orders)

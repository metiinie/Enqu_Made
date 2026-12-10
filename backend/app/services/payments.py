"""Authoritative server-to-server payment confirmation (`confirm_payment`, `ARCHITECTURE.md` §5).

v2 flow:
1. Load `Payment` unlocked; if already terminal (`SUCCESS` on paid order), return idempotently.
2. Call `provider.verify(tx_ref)` BEFORE acquiring any DB row lock.
3. Lock `Payment` with `SELECT ... FOR UPDATE`, re-check non-terminal state, verify exact
   ETB amount/currency, update `Payment` + `Order` + `OrderEvent` + `email_outbox` atomically.
"""

import sqlalchemy as sa
from sqlalchemy.orm import Session, selectinload

from app.core.dates import now_utc
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.core.money import CURRENCY, apply_bps, etb, multiply_minor
from app.models.commerce import Cart, CartItem, Order, OrderEvent, OrderItem, Payment, Shipment
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    ShipmentStatus,
)
from app.models.seller import SellerProfile
from app.providers.mail.types import Mailer
from app.providers.payments.types import PaymentProvider
from app.schemas.orders import OrderDetailResponse
from app.services import admin_notifications as admin_notifications_service
from app.services import inventory as inventory_service
from app.services import orders as orders_service
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email


def _compute_item_platform_fee_minor(
    db: Session,
    line_gross_minor: int,
    *,
    base_unit_price_minor: int | None = None,
    quantity: int = 1,
) -> int:
    fixed = settings_service.get_setting_value(db, "fees.commissionFixedMinor")
    fixed_fee = int(fixed) if fixed is not None else 0
    if base_unit_price_minor is not None:
        base_line = multiply_minor(base_unit_price_minor, quantity)
        markup_fee = max(0, line_gross_minor - base_line)
        return min(markup_fee + fixed_fee, line_gross_minor)
    bps = settings_service.get_setting_value(db, "fees.commissionBps")
    pct_fee = apply_bps(line_gross_minor, int(bps)) if bps is not None else 0
    return min(pct_fee + fixed_fee, line_gross_minor)


def _load_payment(db: Session, cleaned_tx: str) -> Payment | None:
    stmt = (
        sa.select(Payment)
        .options(
            selectinload(Payment.order).selectinload(Order.customer),
            selectinload(Payment.order)
            .selectinload(Order.items)
            .selectinload(OrderItem.seller)
            .selectinload(SellerProfile.user),
            selectinload(Payment.order).selectinload(Order.items).selectinload(OrderItem.review),
            selectinload(Payment.order).selectinload(Order.payments),
            selectinload(Payment.order).selectinload(Order.shipments).selectinload(Shipment.events),
            selectinload(Payment.order).selectinload(Order.events),
            selectinload(Payment.order).selectinload(Order.refunds),
        )
        .where(Payment.tx_ref == cleaned_tx)
    )
    return db.scalars(stmt).one_or_none()


def confirm_payment(
    db: Session,
    *,
    tx_ref: str,
    provider: PaymentProvider,
    mailer: Mailer,
    expected_provider: str | None = None,
) -> OrderDetailResponse:
    cleaned_tx = tx_ref.strip()

    # Step 1: Load unlocked first so HTTP verification never holds a DB row lock
    initial_payment = _load_payment(db, cleaned_tx)
    if initial_payment is None:
        raise NotFoundError("Payment reference not found.")
    if expected_provider is not None and initial_payment.provider != expected_provider:
        raise ConflictError(
            "Payment webhook provider does not match payment record.",
            code="PAYMENT_PROVIDER_MISMATCH",
        )

    initial_order = initial_payment.order
    if initial_payment.status == PaymentStatus.SUCCESS:
        return orders_service.to_order_detail_response(initial_order)

    # Step 2: Call provider over HTTP outside any DB row lock (still run on EXPIRED/CANCELLED
    # orders so genuine late payments are detected, audited, and rejected safely in Step 3/4)
    verified = provider.verify(cleaned_tx)

    # Step 3: Expire identity-map state, lock Order -> Payment (single-table FOR UPDATE, no outer
    # join, consistent lock ordering to avoid PostgreSQL errors/deadlocks), then reload relations.
    db.expire_all()
    locked_order_id = db.execute(
        sa.select(Order.id).where(Order.id == initial_payment.order_id).with_for_update()
    ).scalar_one_or_none()
    if locked_order_id is None:
        raise NotFoundError("Order not found.")
    locked_payment_id = db.execute(
        sa.select(Payment.id).where(Payment.tx_ref == cleaned_tx).with_for_update()
    ).scalar_one_or_none()
    if locked_payment_id is None:
        raise NotFoundError("Payment reference not found.")

    payment = _load_payment(db, cleaned_tx)
    if payment is None:
        raise NotFoundError("Payment reference not found.")
    order = payment.order

    if payment.status == PaymentStatus.SUCCESS:
        return orders_service.to_order_detail_response(order)

    if verified.status == "PENDING":
        if order.status in {
            OrderStatus.EXPIRED,
            OrderStatus.CANCELLED,
            OrderStatus.FAILED,
            OrderStatus.PAID,
            OrderStatus.COMPLETED,
        }:
            raise ConflictError(
                "This order is no longer active and cannot be marked paid.",
                code="ORDER_NOT_PAYABLE",
            )
        payment.status = PaymentStatus.PENDING
        payment.raw_payload = verified.raw
        if order.status == OrderStatus.PENDING_PAYMENT:
            order.payment_status = PaymentStatus.PENDING
        db.flush()
        return orders_service.to_order_detail_response(order)

    now = now_utc()

    if verified.status == "FAILED":
        if order.status == OrderStatus.PENDING_PAYMENT:
            inventory_service.release_reserved_stock(db, order.items)
            order.status = OrderStatus.FAILED
            order.payment_status = PaymentStatus.FAILED
            for item in order.items:
                if item.status == ItemStatus.PENDING:
                    item.status = ItemStatus.CANCELLED
            for shipment in order.shipments:
                if shipment.status == ShipmentStatus.PENDING:
                    shipment.status = ShipmentStatus.CANCELLED
                    shipment.cancelled_at = now
            db.add(
                OrderEvent(
                    order_id=order.id,
                    type=OrderEventType.PAYMENT_FAILED,
                    from_status=OrderStatus.PENDING_PAYMENT.value,
                    to_status=OrderStatus.FAILED.value,
                    actor_id=None,
                    actor_role="SYSTEM",
                    note="Payment failed during provider verification.",
                )
            )
            enqueue_email(
                db,
                to_email=order.customer.email,
                subject=f"Payment failed for order {order.order_number}",
                template="payment.failed",
                body_text=(
                    f"Hello {order.customer.name},\n\n"
                    f"Payment verification failed for order {order.order_number}. "
                    "No charge was completed and reserved items were released.\n"
                ),
                payload={"orderId": order.id, "orderNumber": order.order_number},
            )
        payment.status = PaymentStatus.FAILED
        payment.raw_payload = verified.raw
        db.flush()
        return orders_service.to_order_detail_response(order)

    # Step 4: SUCCESS — validate exact amount, currency, and unique provider_ref
    if verified.currency != CURRENCY or verified.amount_minor != order.total_minor:
        if order.status == OrderStatus.PENDING_PAYMENT:
            inventory_service.release_reserved_stock(db, order.items)
            order.status = OrderStatus.FAILED
            order.payment_status = PaymentStatus.FAILED
            for item in order.items:
                if item.status == ItemStatus.PENDING:
                    item.status = ItemStatus.CANCELLED
            for shipment in order.shipments:
                if shipment.status == ShipmentStatus.PENDING:
                    shipment.status = ShipmentStatus.CANCELLED
                    shipment.cancelled_at = now
            db.add(
                OrderEvent(
                    order_id=order.id,
                    type=OrderEventType.PAYMENT_FAILED,
                    from_status=OrderStatus.PENDING_PAYMENT.value,
                    to_status=OrderStatus.FAILED.value,
                    actor_id=None,
                    actor_role="SYSTEM",
                    note="Payment amount or currency mismatch; flagged and cancelled.",
                )
            )
            enqueue_email(
                db,
                to_email=order.customer.email,
                subject=f"Payment verification issue on order {order.order_number}",
                template="payment.failed",
                body_text=(
                    f"Hello {order.customer.name},\n\n"
                    f"Payment verification for order {order.order_number} could not be confirmed "
                    "due to an amount or currency mismatch. Please contact support if needed.\n"
                ),
                payload={"orderId": order.id, "orderNumber": order.order_number},
            )
        payment.status = PaymentStatus.FAILED
        payment.raw_payload = verified.raw
        db.flush()
        raise ValidationAppError(
            "Verified payment amount or currency did not match the order total.",
            code="PAYMENT_AMOUNT_MISMATCH",
            persist_changes=True,
        )

    dup_ref: str | None = None
    if verified.provider_ref:
        dup_ref = db.execute(
            sa.select(Payment.id).where(
                Payment.provider == payment.provider,
                Payment.provider_ref == verified.provider_ref,
                Payment.id != payment.id,
            )
        ).scalar_one_or_none()
    if dup_ref is not None:
        raise ConflictError("Duplicate payment provider reference.", code="DUPLICATE_PROVIDER_REF")

    if order.status != OrderStatus.PENDING_PAYMENT:
        payment.raw_payload = verified.raw
        late_note = (
            f"Late payment verification for {cleaned_tx} "
            f"(providerRef={verified.provider_ref or 'n/a'}) ignored because order is "
            f"{order.status.value}; manual review/refund may be required."
        )
        already_noted = any(
            ev.type == OrderEventType.NOTE_ADDED and ev.note == late_note for ev in order.events
        )
        if not already_noted:
            db.add(
                OrderEvent(
                    order_id=order.id,
                    type=OrderEventType.NOTE_ADDED,
                    from_status=order.status.value,
                    to_status=order.status.value,
                    actor_id=None,
                    actor_role="SYSTEM",
                    note=late_note,
                )
            )
            record_audit(
                db,
                actor_id=None,
                action="payment.late_or_unpayable_webhook",
                entity_type="Order",
                entity_id=order.id,
                details={
                    "orderNumber": order.order_number,
                    "txRef": cleaned_tx,
                    "providerRef": verified.provider_ref,
                    "orderStatus": order.status.value,
                },
            )
        db.flush()
        raise ConflictError(
            "This order is no longer active and cannot be marked paid.",
            code="ORDER_NOT_PAYABLE",
            persist_changes=True,
        )

    payment.status = PaymentStatus.SUCCESS
    payment.provider_ref = verified.provider_ref
    payment.raw_payload = verified.raw
    payment.verified_at = now

    order.status = OrderStatus.PAID
    order.payment_status = PaymentStatus.SUCCESS
    order.reserved_until = None

    seller_recipients: list[tuple[str, str]] = []
    ordered_product_ids: list[str] = []
    for item in order.items:
        line_gross = multiply_minor(item.unit_price_minor, item.quantity)
        fee_minor = _compute_item_platform_fee_minor(
            db,
            line_gross,
            base_unit_price_minor=item.base_unit_price_minor,
            quantity=item.quantity,
        )
        item.initial_platform_fee_minor = fee_minor
        item.platform_fee_minor = fee_minor
        item.status = ItemStatus.PENDING
        seller_recipients.append((item.seller.user.email, item.seller.shop_name))
        ordered_product_ids.append(item.product_id)

    db.add(
        OrderEvent(
            order_id=order.id,
            type=OrderEventType.PAYMENT_SUCCEEDED,
            from_status=OrderStatus.PENDING_PAYMENT.value,
            to_status=OrderStatus.PAID.value,
            actor_id=None,
            actor_role="SYSTEM",
            note="Payment verified; order ready for seller acceptance.",
        )
    )

    total_formatted = etb(order.total_minor)
    admin_notifications_service.create_admin_notification(
        db,
        kind="PAYMENT_CONFIRMED",
        severity="INFO",
        title=f"Payment confirmed: {order.order_number}",
        message=f"{order.customer.name} paid {total_formatted} for order {order.order_number}.",
        href="/admin/orders",
        actor_user_id=order.customer_id,
        actor_label=f"{order.customer.name} ({order.customer.email})",
        entity_type="Order",
        entity_id=order.id,
        details={"orderNumber": order.order_number, "totalMinor": order.total_minor},
    )
    enqueue_email(
        db,
        to_email=order.customer.email,
        subject=f"Order confirmed: {order.order_number}",
        template="order.paid_customer",
        body_text=(
            f"Hello {order.customer.name},\n\n"
            f"We verified your payment of {total_formatted} for order {order.order_number}.\n"
        ),
        payload={"orderId": order.id, "orderNumber": order.order_number},
    )
    for s_email, s_shop in dict.fromkeys(seller_recipients):
        enqueue_email(
            db,
            to_email=s_email,
            subject=f"New paid order {order.order_number} for {s_shop}",
            template="order.paid_seller",
            body_text=f"Hello {s_shop},\n\nYou have a new paid order ({order.order_number}).\n",
            payload={"orderId": order.id, "orderNumber": order.order_number},
        )

    # Remove purchased items from the customer's active cart
    customer_cart = db.execute(
        sa.select(Cart).where(Cart.user_id == order.customer_id)
    ).scalar_one_or_none()
    if customer_cart is not None and ordered_product_ids:
        db.execute(
            sa.delete(CartItem).where(
                CartItem.cart_id == customer_cart.id,
                CartItem.product_id.in_(ordered_product_ids),
            )
        )

    db.flush()

    db.expire(order, ["events"])
    reloaded = orders_service._load_order_with_relations(db, order.id)
    assert reloaded is not None
    return orders_service.to_order_detail_response(reloaded)

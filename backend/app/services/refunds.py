"""Refund lifecycle service: customer request, admin decision, provider/manual settlement (§13).

Enforces:
- `refunded_minor + amount_minor <= unit_price_minor * quantity` and total refunds <= paid total
- Cumulative proportional `platform_fee_minor` recompute using half-up integer rounding (§5)
- `refunds.requestWindowDays` check on buyer requests
- `PENDING_MANUAL` fallback when provider refund is unsupported or manual settlement is chosen
- Immutable `OrderEvent` + `AuditLog` + transactional sales-summary recompute hook
"""

from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.cache import invalidate_public_cache
from app.core.dates import coerce_utc, now_utc
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError, assert_owns
from app.core.money import ensure_positive_minor, etb, multiply_minor, round_half_up_ratio
from app.models.catalogue import Product
from app.models.commerce import Order, OrderEvent, OrderItem, Refund, Shipment
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    RefundKind,
    RefundStatus,
)
from app.models.seller import SellerProfile
from app.providers.mail.types import Mailer
from app.providers.payments.types import PaymentProvider
from app.schemas.fulfilment import (
    AdminRefundCreateRequest,
    AdminRefundDecisionRequest,
    AdminRefundMarkProcessedRequest,
    CustomerRefundCreateRequest,
    RefundResponse,
)
from app.services import admin_notifications as admin_notifications_service
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email
from app.services.fulfilment import (
    derive_shipment_status,
    notify_seller_sales_changed,
    recompute_order_completion_status,
    to_refund_response,
)


def _load_order_for_refund(
    db: Session,
    order_id: str,
    *,
    for_update: bool = False,
) -> Order:
    if for_update:
        locked_id = db.execute(
            sa.select(Order.id).where(Order.id == order_id).with_for_update()
        ).scalar_one_or_none()
        if locked_id is None:
            raise NotFoundError("Order not found.")
    stmt = (
        sa.select(Order)
        .options(
            joinedload(Order.customer),
            selectinload(Order.items).joinedload(OrderItem.seller).joinedload(SellerProfile.user),
            selectinload(Order.payments),
            selectinload(Order.shipments).selectinload(Shipment.events),
            selectinload(Order.events),
            selectinload(Order.refunds).joinedload(Refund.order_item),
        )
        .where(Order.id == order_id)
    )
    order = db.execute(stmt).scalar_one_or_none()
    if order is None:
        raise NotFoundError("Order not found.")
    return order


def _assert_order_refund_cap(
    order: Order, additional_minor: int, *, exclude_refund_id: str = ""
) -> None:
    paid_total = sum(p.amount_minor for p in order.payments if p.status == PaymentStatus.SUCCESS)
    active_refunds = sum(
        r.amount_minor
        for r in order.refunds
        if r.id != exclude_refund_id
        and r.status in {RefundStatus.APPROVED, RefundStatus.PROCESSED, RefundStatus.PENDING_MANUAL}
    )
    if active_refunds + additional_minor > paid_total:
        raise ConflictError(
            "Total refunds on this order cannot exceed the verified payment total.",
            code="REFUND_EXCEEDS_ORDER_TOTAL",
        )


def _apply_processed_refund_to_item(
    db: Session,
    *,
    order: Order,
    item: OrderItem | None,
    refund: Refund,
    restock: bool,
    actor_id: str,
    note_detail: str | None = None,
) -> None:
    if item is None:
        # Delivery-fee refund
        db.add(
            OrderEvent(
                order_id=order.id,
                type=OrderEventType.REFUND_PROCESSED,
                from_status=RefundStatus.APPROVED.value,
                to_status=RefundStatus.PROCESSED.value,
                actor_id=actor_id,
                actor_role="ADMIN",
                note=f"Delivery fee refund processed: {etb(refund.amount_minor)}",
            )
        )
        return

    line_gross = multiply_minor(item.unit_price_minor, item.quantity)
    prev_net = line_gross - item.refunded_minor
    new_refunded = item.refunded_minor + refund.amount_minor
    if new_refunded > line_gross:
        raise ConflictError(
            "Refund amount exceeds the remaining refundable balance on this item.",
            code="REFUND_EXCEEDS_LINE_TOTAL",
        )
    new_net = line_gross - new_refunded

    # Cumulative proportional fee retention (`BUSINESS_RULES.md` §5):
    # Scale strictly from the initial snapshotted fee on the order item (no drift across refunds).
    if (
        item.initial_platform_fee_minor <= 0
        and item.refunded_minor == 0
        and item.platform_fee_minor > 0
    ):
        item.initial_platform_fee_minor = item.platform_fee_minor
    base_fee = item.initial_platform_fee_minor
    if new_net == 0:
        item.platform_fee_minor = 0
    elif base_fee > 0 and line_gross > 0:
        item.platform_fee_minor = round_half_up_ratio(base_fee * new_net, line_gross)
    elif item.platform_fee_minor > 0 and prev_net > 0:
        item.platform_fee_minor = round_half_up_ratio(item.platform_fee_minor * new_net, prev_net)

    prev_refunded_qty = item.refunded_quantity
    item.refunded_minor = new_refunded
    if item.unit_price_minor > 0:
        item.refunded_quantity = min(item.quantity, new_refunded // item.unit_price_minor)
    else:
        item.refunded_quantity = item.quantity if new_net == 0 else prev_refunded_qty

    was_already_cancelled = item.status == ItemStatus.CANCELLED
    if new_net == 0:
        item.status = ItemStatus.REFUNDED

    restock_delta = max(0, item.refunded_quantity - prev_refunded_qty)
    if restock and not was_already_cancelled and restock_delta > 0:
        db.execute(
            sa.update(Product)
            .where(Product.id == item.product_id)
            .values(stock=Product.stock + restock_delta)
        )
        invalidate_public_cache()

    seller_items = [i for i in order.items if i.seller_id == item.seller_id]
    shipment = next((s for s in order.shipments if s.seller_id == item.seller_id), None)
    if shipment is not None:
        shipment.status = derive_shipment_status(seller_items)

    extra = f" ({note_detail})" if note_detail else ""
    db.add(
        OrderEvent(
            order_id=order.id,
            shipment_id=shipment.id if shipment is not None else None,
            order_item_id=item.id,
            type=OrderEventType.REFUND_PROCESSED,
            from_status=RefundStatus.APPROVED.value,
            to_status=RefundStatus.PROCESSED.value,
            actor_id=actor_id,
            actor_role="ADMIN",
            note=f"Refund processed for {item.title_snapshot}: {etb(refund.amount_minor)}{extra}",
        )
    )

    recompute_order_completion_status(order)
    notify_seller_sales_changed(db, item.seller_id)


def request_customer_refund(
    db: Session,
    *,
    order_id: str,
    customer_id: str,
    data: CustomerRefundCreateRequest,
) -> RefundResponse:
    order = _load_order_for_refund(db, order_id, for_update=True)
    assert_owns(order.customer_id, customer_id, "order")

    if order.payment_status != PaymentStatus.SUCCESS or order.status not in {
        OrderStatus.PAID,
        OrderStatus.COMPLETED,
    }:
        raise ValidationAppError("Refunds can only be requested on paid orders.")

    item = next((i for i in order.items if i.id == data.order_item_id), None)
    if item is None:
        raise NotFoundError("Order item not found.")

    window_days = settings_service.get_setting_value(db, "refunds.requestWindowDays")
    if window_days is not None and item.delivered_at is not None:
        deadline = coerce_utc(item.delivered_at) + timedelta(days=int(window_days))
        if now_utc() > deadline:
            raise ValidationAppError(
                f"Refund requests must be submitted within {window_days} day(s) of delivery.",
                code="REFUND_WINDOW_EXPIRED",
            )

    raw_note = (data.note or data.reason or "").strip()
    reason_label = (
        raw_note if len(raw_note) >= 3 else data.reason_code.value.replace("_", " ").title()
    )

    line_gross = multiply_minor(item.unit_price_minor, item.quantity)
    committed_or_open = sum(
        r.amount_minor
        for r in order.refunds
        if r.order_item_id == item.id
        and r.status in {RefundStatus.REQUESTED, RefundStatus.APPROVED, RefundStatus.PENDING_MANUAL}
    )
    max_remaining = line_gross - item.refunded_minor - committed_or_open
    if max_remaining <= 0:
        raise ConflictError(
            "A refund is already open or completed for the full value of this item.",
            code="REFUND_ALREADY_EXISTS",
        )

    requested_amount = data.amount_minor if data.amount_minor is not None else max_remaining
    ensure_positive_minor(requested_amount, "amount_minor")
    if requested_amount > max_remaining:
        raise ValidationAppError(
            f"Requested refund exceeds remaining refundable amount ({etb(max_remaining)})."
        )

    payment = next((p for p in order.payments if p.status == PaymentStatus.SUCCESS), None)
    shipment = next((s for s in order.shipments if s.seller_id == item.seller_id), None)
    refund = Refund(
        order_id=order.id,
        order_item_id=item.id,
        payment_id=payment.id if payment is not None else None,
        kind=RefundKind.ITEM,
        reason_code=data.reason_code,
        amount_minor=requested_amount,
        reason=reason_label,
        customer_note=raw_note or None,
        status=RefundStatus.REQUESTED,
        requested_by_id=customer_id,
    )
    db.add(refund)
    db.add(
        OrderEvent(
            order_id=order.id,
            shipment_id=shipment.id if shipment is not None else None,
            order_item_id=item.id,
            type=OrderEventType.REFUND_REQUESTED,
            from_status=None,
            to_status=RefundStatus.REQUESTED.value,
            actor_id=customer_id,
            actor_role="CUSTOMER",
            note=f"Refund requested ({etb(requested_amount)}): {reason_label}",
        )
    )
    db.flush()
    enqueue_email(
        db,
        to_email=order.customer.email,
        subject=f"Refund request received for order {order.order_number}",
        template="refund.requested",
        body_text=(
            f"Hello {order.customer.name},\n\n"
            f"We received your refund request of {etb(requested_amount)} "
            f"for {item.title_snapshot} (order {order.order_number}).\n"
        ),
        payload={"orderId": order.id, "refundId": refund.id, "status": "REQUESTED"},
    )
    if item.seller and item.seller.user and item.seller.user.email:
        enqueue_email(
            db,
            to_email=item.seller.user.email,
            subject=f"Refund requested on order {order.order_number}",
            template="seller.refund_requested",
            body_text=(
                f"Hello {item.seller.shop_name},\n\n"
                f"A buyer requested a refund of {etb(requested_amount)} "
                f"for '{item.title_snapshot}' on order {order.order_number}.\n"
            ),
            payload={"orderId": order.id, "refundId": refund.id, "sellerId": item.seller_id},
        )
    db.flush()
    admin_notifications_service.create_admin_notification(
        db,
        kind="REFUND_REQUESTED",
        severity="ACTION",
        title=f"Refund requested: {order.order_number}",
        message=(
            f"{order.customer.name} requested {etb(requested_amount)} for "
            f"'{item.title_snapshot}' ({reason_label})."
        ),
        href="/admin/refunds",
        actor_user_id=customer_id,
        actor_label=f"{order.customer.name} ({order.customer.email})",
        entity_type="Refund",
        entity_id=refund.id,
        details={
            "orderId": order.id,
            "orderNumber": order.order_number,
            "amountMinor": requested_amount,
        },
    )
    refund.order_item = item
    return to_refund_response(refund, order.order_number)


def list_admin_refunds(
    db: Session,
    *,
    status: RefundStatus | None = None,
) -> list[RefundResponse]:
    stmt = (
        sa.select(Refund)
        .options(joinedload(Refund.order), joinedload(Refund.order_item))
        .order_by(Refund.created_at.desc(), Refund.id.asc())
    )
    if status is not None:
        stmt = stmt.where(Refund.status == status)
    rows = list(db.execute(stmt).scalars().all())
    return [to_refund_response(r, r.order.order_number) for r in rows]


def _execute_refund_approval(
    db: Session,
    *,
    order: Order,
    item: OrderItem | None,
    refund: Refund,
    actor_id: str,
    payment_provider: PaymentProvider,
    mailer: Mailer,
    force_manual: bool,
    restock: bool,
    audit_action: str,
    admin_note: str | None = None,
) -> RefundResponse:
    if item is not None:
        line_gross = multiply_minor(item.unit_price_minor, item.quantity)
        already_pending = sum(
            r.amount_minor
            for r in order.refunds
            if r.order_item_id == item.id
            and r.id != refund.id
            and r.status in {RefundStatus.APPROVED, RefundStatus.PENDING_MANUAL}
        )
        if item.refunded_minor + already_pending + refund.amount_minor > line_gross:
            raise ConflictError(
                "Refund amount exceeds the remaining refundable item balance.",
                code="REFUND_EXCEEDS_LINE_TOTAL",
            )
    elif refund.kind == RefundKind.DELIVERY_FEE:
        already_delivery = sum(
            r.amount_minor
            for r in order.refunds
            if r.kind == RefundKind.DELIVERY_FEE
            and r.id != refund.id
            and r.status
            in {RefundStatus.APPROVED, RefundStatus.PROCESSED, RefundStatus.PENDING_MANUAL}
        )
        if already_delivery + refund.amount_minor > order.delivery_fee_minor:
            raise ConflictError(
                "Delivery fee refunds cannot exceed the order delivery fee.",
                code="REFUND_EXCEEDS_DELIVERY_FEE",
            )
    _assert_order_refund_cap(order, refund.amount_minor, exclude_refund_id=refund.id)

    now = now_utc()
    payment = next((p for p in order.payments if p.status == PaymentStatus.SUCCESS), None)
    refund.decided_by_id = actor_id
    refund.decided_at = now
    if admin_note and admin_note.strip():
        refund.admin_note = admin_note.strip()
    refund.status = RefundStatus.APPROVED

    provider_succeeded = False
    provider_refund_ref: str | None = None
    if not force_manual and payment is not None and payment.provider_ref:
        try:
            ok, raw_res = payment_provider.refund(payment.provider_ref, refund.amount_minor)
            provider_succeeded = ok
            if isinstance(raw_res, dict):
                provider_refund_ref = str(raw_res.get("providerRef") or "") or None
        except NotImplementedError:
            provider_succeeded = False

    if provider_succeeded:
        refund.status = RefundStatus.PROCESSED
        refund.processed_at = now
        refund.provider_refund_ref = provider_refund_ref
        _apply_processed_refund_to_item(
            db,
            order=order,
            item=item,
            refund=refund,
            restock=restock,
            actor_id=actor_id,
        )
    else:
        refund.status = RefundStatus.PENDING_MANUAL
        db.add(
            OrderEvent(
                order_id=order.id,
                order_item_id=item.id if item is not None else None,
                type=OrderEventType.REFUND_DECIDED,
                from_status=RefundStatus.REQUESTED.value,
                to_status=RefundStatus.PENDING_MANUAL.value,
                actor_id=actor_id,
                actor_role="ADMIN",
                note=f"Refund approved for manual settlement ({etb(refund.amount_minor)}).",
            )
        )

    record_audit(
        db,
        actor_id=actor_id,
        action=audit_action,
        entity_type="Refund",
        entity_id=refund.id,
        details={
            "orderId": order.id,
            "orderNumber": order.order_number,
            "orderItemId": item.id if item is not None else None,
            "kind": str(refund.kind),
            "amountMinor": refund.amount_minor,
            "status": str(refund.status),
            "restock": restock,
        },
    )
    enqueue_email(
        db,
        to_email=order.customer.email,
        subject=f"Refund update for order {order.order_number}: {refund.status}",
        template="refund.status_changed",
        body_text=(
            f"Hello {order.customer.name},\n\n"
            f"Your refund of {etb(refund.amount_minor)} for order {order.order_number} "
            f"is now {refund.status}.\n"
        ),
        payload={"orderId": order.id, "refundId": refund.id, "status": str(refund.status)},
    )
    if item is not None and item.seller and item.seller.user and item.seller.user.email:
        enqueue_email(
            db,
            to_email=item.seller.user.email,
            subject=f"Refund update on order {order.order_number}: {refund.status}",
            template="seller.refund_status_changed",
            body_text=(
                f"Hello {item.seller.shop_name},\n\n"
                f"A refund of {etb(refund.amount_minor)} on '{item.title_snapshot}' "
                f"(order {order.order_number}) is now {refund.status}.\n"
            ),
            payload={
                "orderId": order.id,
                "refundId": refund.id,
                "sellerId": item.seller_id,
                "status": str(refund.status),
            },
        )
    db.flush()
    refund.order_item = item
    return to_refund_response(refund, order.order_number)


def create_admin_refund(
    db: Session,
    *,
    data: AdminRefundCreateRequest,
    actor_id: str,
    payment_provider: PaymentProvider,
    mailer: Mailer,
) -> RefundResponse:
    ensure_positive_minor(data.amount_minor, "amount_minor")
    order = _load_order_for_refund(db, data.order_id, for_update=True)
    if order.payment_status != PaymentStatus.SUCCESS:
        raise ValidationAppError("Cannot refund an unpaid order.")

    item: OrderItem | None = None
    if data.kind == RefundKind.ITEM or data.order_item_id:
        item = next((i for i in order.items if i.id == data.order_item_id), None)
        if item is None:
            raise NotFoundError("Order item not found on this order.")

    payment = next((p for p in order.payments if p.status == PaymentStatus.SUCCESS), None)
    refund = Refund(
        order_id=order.id,
        order_item_id=item.id if item is not None else None,
        payment_id=payment.id if payment is not None else None,
        kind=data.kind,
        reason_code=data.reason_code,
        amount_minor=data.amount_minor,
        reason=data.reason.strip(),
        admin_note=data.reason.strip(),
        status=RefundStatus.REQUESTED,
        requested_by_id=actor_id,
    )
    db.add(refund)
    db.flush()

    return _execute_refund_approval(
        db,
        order=order,
        item=item,
        refund=refund,
        actor_id=actor_id,
        payment_provider=payment_provider,
        mailer=mailer,
        force_manual=data.force_manual,
        restock=data.restock,
        audit_action="refund.create",
    )


def decide_admin_refund(
    db: Session,
    *,
    refund_id: str,
    data: AdminRefundDecisionRequest,
    actor_id: str,
    payment_provider: PaymentProvider,
    mailer: Mailer,
) -> RefundResponse:
    refund_order_id = db.execute(
        sa.select(Refund.order_id).where(Refund.id == refund_id)
    ).scalar_one_or_none()
    if refund_order_id is None:
        raise NotFoundError("Refund record not found.")

    order = _load_order_for_refund(db, refund_order_id, for_update=True)
    db.execute(sa.select(Refund.id).where(Refund.id == refund_id).with_for_update()).scalar_one()
    refund_in_order = next((r for r in order.refunds if r.id == refund_id), None)
    if refund_in_order is None:
        raise NotFoundError("Refund record not found.")
    if refund_in_order.status != RefundStatus.REQUESTED:
        raise ConflictError(f"Refund is already in '{refund_in_order.status}' status.")

    if data.decision == "REJECT":
        now = now_utc()
        refund_in_order.status = RefundStatus.REJECTED
        refund_in_order.decided_by_id = actor_id
        refund_in_order.decided_at = now
        if data.reason and data.reason.strip():
            refund_in_order.admin_note = data.reason.strip()
            refund_in_order.reason = f"{refund_in_order.reason} | Admin note: {data.reason.strip()}"
        db.add(
            OrderEvent(
                order_id=order.id,
                order_item_id=refund_in_order.order_item_id,
                type=OrderEventType.REFUND_DECIDED,
                from_status=RefundStatus.REQUESTED.value,
                to_status=RefundStatus.REJECTED.value,
                actor_id=actor_id,
                actor_role="ADMIN",
                note=f"Refund rejected: {data.reason or 'See admin note'}",
            )
        )
        record_audit(
            db,
            actor_id=actor_id,
            action="refund.reject",
            entity_type="Refund",
            entity_id=refund_in_order.id,
            details={
                "orderId": order.id,
                "orderNumber": order.order_number,
                "amountMinor": refund_in_order.amount_minor,
                "reason": data.reason,
            },
        )
        enqueue_email(
            db,
            to_email=order.customer.email,
            subject=f"Refund update for order {order.order_number}: REJECTED",
            template="refund.status_changed",
            body_text=(
                f"Hello {order.customer.name},\n\n"
                f"Your refund request of {etb(refund_in_order.amount_minor)} "
                f"for order {order.order_number} was rejected.\n"
            ),
            payload={
                "orderId": order.id,
                "refundId": refund_in_order.id,
                "status": "REJECTED",
            },
        )
        rej_item = (
            next((i for i in order.items if i.id == refund_in_order.order_item_id), None)
            if refund_in_order.order_item_id
            else None
        )
        if rej_item is not None and rej_item.seller and rej_item.seller.user.email:
            enqueue_email(
                db,
                to_email=rej_item.seller.user.email,
                subject=f"Refund request rejected on order {order.order_number}",
                template="seller.refund_status_changed",
                body_text=(
                    f"Hello {rej_item.seller.shop_name},\n\n"
                    f"The refund request on '{rej_item.title_snapshot}' "
                    f"(order {order.order_number}) was rejected.\n"
                ),
                payload={
                    "orderId": order.id,
                    "refundId": refund_in_order.id,
                    "sellerId": rej_item.seller_id,
                    "status": "REJECTED",
                },
            )
        db.flush()
        return to_refund_response(refund_in_order, order.order_number)

    item: OrderItem | None = None
    if refund_in_order.order_item_id is not None:
        item = next((i for i in order.items if i.id == refund_in_order.order_item_id), None)
        if item is None:
            raise NotFoundError("Order item not found.")

    return _execute_refund_approval(
        db,
        order=order,
        item=item,
        refund=refund_in_order,
        actor_id=actor_id,
        payment_provider=payment_provider,
        mailer=mailer,
        force_manual=data.force_manual,
        restock=data.restock,
        audit_action="refund.approve",
        admin_note=data.reason,
    )


def mark_manual_refund_processed(
    db: Session,
    *,
    refund_id: str,
    data: AdminRefundMarkProcessedRequest,
    actor_id: str,
    mailer: Mailer,
) -> RefundResponse:
    refund_order_id = db.execute(
        sa.select(Refund.order_id).where(Refund.id == refund_id)
    ).scalar_one_or_none()
    if refund_order_id is None:
        raise NotFoundError("Refund record not found.")

    order = _load_order_for_refund(db, refund_order_id, for_update=True)
    db.execute(sa.select(Refund.id).where(Refund.id == refund_id).with_for_update()).scalar_one()
    refund_in_order = next((r for r in order.refunds if r.id == refund_id), None)
    if refund_in_order is None:
        raise NotFoundError("Refund record not found.")
    if refund_in_order.status != RefundStatus.PENDING_MANUAL:
        raise ConflictError("Only PENDING_MANUAL refunds can be marked manually processed.")
    item: OrderItem | None = None
    if refund_in_order.order_item_id is not None:
        item = next((i for i in order.items if i.id == refund_in_order.order_item_id), None)
        if item is None:
            raise NotFoundError("Order item not found.")

    refund_in_order.status = RefundStatus.PROCESSED
    refund_in_order.processed_at = now_utc()
    if data.reference_note:
        refund_in_order.provider_refund_ref = data.reference_note.strip()[:160]
    _apply_processed_refund_to_item(
        db,
        order=order,
        item=item,
        refund=refund_in_order,
        restock=data.restock,
        actor_id=actor_id,
        note_detail=data.reference_note,
    )

    record_audit(
        db,
        actor_id=actor_id,
        action="refund.mark_processed",
        entity_type="Refund",
        entity_id=refund_in_order.id,
        details={
            "orderId": order.id,
            "orderNumber": order.order_number,
            "amountMinor": refund_in_order.amount_minor,
            "referenceNote": data.reference_note,
            "restock": data.restock,
        },
    )
    enqueue_email(
        db,
        to_email=order.customer.email,
        subject=f"Refund processed for order {order.order_number}",
        template="refund.status_changed",
        body_text=(
            f"Hello {order.customer.name},\n\n"
            f"Your refund of {etb(refund_in_order.amount_minor)} for order {order.order_number} "
            "has been processed.\n"
        ),
        payload={
            "orderId": order.id,
            "refundId": refund_in_order.id,
            "status": "PROCESSED",
        },
    )
    if item is not None and item.seller and item.seller.user and item.seller.user.email:
        enqueue_email(
            db,
            to_email=item.seller.user.email,
            subject=f"Refund processed on order {order.order_number}",
            template="seller.refund_status_changed",
            body_text=(
                f"Hello {item.seller.shop_name},\n\n"
                f"A refund of {etb(refund_in_order.amount_minor)} on '{item.title_snapshot}' "
                f"(order {order.order_number}) has been processed.\n"
            ),
            payload={
                "orderId": order.id,
                "refundId": refund_in_order.id,
                "sellerId": item.seller_id,
                "status": "PROCESSED",
            },
        )
    db.flush()
    refund_in_order.order_item = item
    return to_refund_response(refund_in_order, order.order_number)

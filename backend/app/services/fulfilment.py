"""Shipment & OrderItem fulfilment workflow, seller order inbox, SLA expiry, and dashboard stats.

v2 rules (`docs/BUSINESS_RULES.md` §§2, 5, 13):
- `Shipment` is the per-seller fulfilment unit (`PENDING -> ACCEPTED -> PREPARING -> DISPATCHED`
  `-> DELIVERED`, or `CANCELLED` before dispatch); items mirror it in the same transaction.
- Single immutable `OrderEvent` timeline shared across Customer, Seller (scoped), and Admin.
- Order derivation after `PAID`: when every item is terminal (`DELIVERED`, `CANCELLED`, `REFUNDED`),
  order is `COMPLETED` if any item has `delivered_at IS NOT NULL`, else `CANCELLED`.
- Cross-seller access returns `404 NOT_FOUND`.
- Seller SLA job (`expire_unaccepted_shipments`) cancels & refunds stale `PENDING` shipments.
"""

from collections.abc import Callable
from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.dates import coerce_utc, now_utc
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.core.money import etb, multiply_minor
from app.models.catalogue import Product
from app.models.commerce import Order, OrderEvent, OrderItem, Payment, Refund, Shipment
from app.models.enums import (
    EnquiryStatus,
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    PayoutStatus,
    ProductStatus,
    RefundKind,
    RefundReason,
    RefundStatus,
    ShipmentStatus,
)
from app.models.seller import Enquiry, Payout, SellerProfile
from app.models.user import User
from app.providers.mail.types import Mailer
from app.providers.payments import get_payment_provider_by_name
from app.providers.payments.types import PaymentProvider
from app.schemas.fulfilment import (
    AdminOrderDetailResponse,
    AdminOrderSummaryResponse,
    LowStockProductItem,
    OrderItemTransitionRequest,
    RefundResponse,
    SellerDashboardResponse,
    SellerOrderDetailResponse,
    SellerOrderSummaryResponse,
)
from app.schemas.orders import OrderItemResponse, ShipmentResponse
from app.services import inventory as inventory_service
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email
from app.services.orders import to_order_event_response, to_shipment_event_response

ALLOWED_SHIPMENT_TRANSITIONS: dict[ShipmentStatus, set[ShipmentStatus]] = {
    ShipmentStatus.PENDING: {ShipmentStatus.ACCEPTED, ShipmentStatus.CANCELLED},
    ShipmentStatus.ACCEPTED: {ShipmentStatus.PREPARING, ShipmentStatus.CANCELLED},
    ShipmentStatus.PREPARING: {ShipmentStatus.DISPATCHED, ShipmentStatus.CANCELLED},
    ShipmentStatus.DISPATCHED: {ShipmentStatus.DELIVERED},
    ShipmentStatus.DELIVERED: set(),
    ShipmentStatus.CANCELLED: set(),
}

ALLOWED_ITEM_TRANSITIONS: dict[ItemStatus, set[ItemStatus]] = {
    ItemStatus.PENDING: {ItemStatus.ACCEPTED, ItemStatus.CANCELLED},
    ItemStatus.ACCEPTED: {ItemStatus.PREPARING, ItemStatus.CANCELLED},
    ItemStatus.PREPARING: {ItemStatus.DISPATCHED, ItemStatus.CANCELLED},
    ItemStatus.DISPATCHED: {ItemStatus.DELIVERED},
    ItemStatus.DELIVERED: set(),
    ItemStatus.CANCELLED: set(),
    ItemStatus.REFUNDED: set(),
}

_sales_recompute_hook: Callable[[Session, str], None] | None = None


def register_sales_recompute_hook(hook: Callable[[Session, str], None]) -> None:
    global _sales_recompute_hook
    _sales_recompute_hook = hook


def notify_seller_sales_changed(db: Session, seller_id: str) -> None:
    if _sales_recompute_hook is not None:
        _sales_recompute_hook(db, seller_id)


def _load_full_order(db: Session, order_id: str) -> Order | None:
    stmt = (
        sa.select(Order)
        .options(
            joinedload(Order.customer),
            selectinload(Order.items).joinedload(OrderItem.seller).joinedload(SellerProfile.user),
            selectinload(Order.items).selectinload(OrderItem.review),
            selectinload(Order.shipments).selectinload(Shipment.events),
            selectinload(Order.events),
            selectinload(Order.refunds).joinedload(Refund.order_item),
            selectinload(Order.payments),
        )
        .where(Order.id == order_id)
    )
    return db.execute(stmt).scalar_one_or_none()


def _lock_and_load_full_order(db: Session, order_id: str) -> Order | None:
    locked_id = db.execute(
        sa.select(Order.id).where(Order.id == order_id).with_for_update()
    ).scalar_one_or_none()
    if locked_id is None:
        return None
    return _load_full_order(db, locked_id)


def _cancelled_delivery_fee_budget_minor(order: Order, shipment_fee_minor: int) -> int:
    """Compute remaining refundable delivery fee attributable to a newly cancelled shipment."""
    if shipment_fee_minor <= 0:
        return 0
    cancelled_shipments_total = sum(
        s.fee_minor for s in order.shipments if s.status == ShipmentStatus.CANCELLED
    )
    existing_delivery_refunds = sum(
        r.amount_minor
        for r in order.refunds
        if r.kind == RefundKind.DELIVERY_FEE and r.status != RefundStatus.REJECTED
    )
    eligible_cap = min(order.delivery_fee_minor, cancelled_shipments_total)
    return min(shipment_fee_minor, max(0, eligible_cap - existing_delivery_refunds))


def _extract_provider_refund_ref(raw_res: object) -> str | None:
    if isinstance(raw_res, dict):
        return str(raw_res.get("providerRef") or "") or None
    return None


def _execute_cancellation_refund(
    db: Session,
    *,
    order: Order,
    payment: Payment | None,
    order_item: OrderItem | None,
    shipment_id: str | None,
    kind: RefundKind,
    reason_code: RefundReason,
    amount_minor: int,
    reason: str,
    actor_id: str | None,
    actor_role: str,
    admin_note: str | None = None,
    payment_provider: PaymentProvider | None = None,
    resolve_provider: Callable[[str], PaymentProvider] | None = None,
) -> Refund:
    now = now_utc()
    provider_ok = False
    provider_refund_ref: str | None = None
    if payment is not None and payment.provider_ref:
        try:
            provider = (
                resolve_provider(payment.provider)
                if resolve_provider is not None
                else (
                    payment_provider
                    if payment_provider is not None
                    else get_payment_provider_by_name(payment.provider)
                )
            )
            ok, raw_res = provider.refund(payment.provider_ref, amount_minor)
            provider_ok = ok
            provider_refund_ref = _extract_provider_refund_ref(raw_res) if ok else None
        except Exception:
            provider_ok = False
            provider_refund_ref = None

    if provider_ok and order_item is not None:
        line_gross = multiply_minor(order_item.unit_price_minor, order_item.quantity)
        order_item.refunded_minor = min(line_gross, order_item.refunded_minor + amount_minor)
        order_item.refunded_quantity = order_item.quantity

    refund_status = RefundStatus.PROCESSED if provider_ok else RefundStatus.PENDING_MANUAL
    refund = Refund(
        order_id=order.id,
        order_item_id=order_item.id if order_item is not None else None,
        payment_id=payment.id if payment is not None else None,
        kind=kind,
        reason_code=reason_code,
        amount_minor=amount_minor,
        reason=reason,
        admin_note=admin_note,
        status=refund_status,
        provider_refund_ref=provider_refund_ref,
        requested_by_id=actor_id,
        decided_by_id=actor_id,
        decided_at=now,
        processed_at=now if provider_ok else None,
    )
    db.add(refund)
    db.add(
        OrderEvent(
            order_id=order.id,
            shipment_id=shipment_id,
            order_item_id=order_item.id if order_item is not None else None,
            type=(
                OrderEventType.REFUND_PROCESSED if provider_ok else OrderEventType.REFUND_DECIDED
            ),
            from_status=None,
            to_status=refund_status.value,
            actor_id=actor_id,
            actor_role=actor_role,
            note=f"{reason} ({etb(amount_minor)}) -> {refund_status.value}",
        )
    )
    enqueue_email(
        db,
        to_email=order.customer.email,
        subject=f"Refund update for order {order.order_number}: {refund_status.value}",
        template="refund.status_changed",
        body_text=(
            f"Hello {order.customer.name},\n\n"
            f"A refund of {etb(amount_minor)} for order {order.order_number} "
            f"is now {refund_status.value}.\n"
        ),
        payload={"orderId": order.id, "status": refund_status.value},
    )
    return refund


def to_refund_response(refund: Refund, order_number: str) -> RefundResponse:
    return RefundResponse(
        id=refund.id,
        order_id=refund.order_id,
        order_number=order_number,
        order_item_id=refund.order_item_id,
        item_title=refund.order_item.title_snapshot if refund.order_item is not None else None,
        payment_id=refund.payment_id,
        kind=refund.kind,
        reason_code=refund.reason_code,
        amount_minor=refund.amount_minor,
        reason=refund.reason,
        customer_note=refund.customer_note,
        admin_note=refund.admin_note,
        status=refund.status,
        decided_by_id=refund.decided_by_id,
        created_at=refund.created_at,
        processed_at=refund.processed_at,
    )


def _to_item_response(item: OrderItem) -> OrderItemResponse:
    return OrderItemResponse(
        id=item.id,
        shipment_id=item.shipment_id,
        product_id=item.product_id,
        seller_id=item.seller_id,
        seller_shop_name=item.seller.shop_name,
        seller_slug=item.seller.slug,
        title_snapshot=item.title_snapshot,
        base_unit_price_minor=item.base_unit_price_minor,
        unit_price_minor=item.unit_price_minor,
        quantity=item.quantity,
        line_total_minor=multiply_minor(item.unit_price_minor, item.quantity),
        status=item.status,
        platform_fee_minor=item.platform_fee_minor,
        refunded_quantity=item.refunded_quantity,
        refunded_minor=item.refunded_minor,
        delivered_at=item.delivered_at,
        rank_excluded_at=item.rank_excluded_at,
        rank_excluded_reason=item.rank_excluded_reason,
        has_review=item.review is not None,
    )


def _to_shipment_response(shipment: Shipment, order_events: list[OrderEvent]) -> ShipmentResponse:
    ordered_ev = sorted(order_events, key=lambda e: (coerce_utc(e.created_at), e.id))
    scoped = [ev for ev in ordered_ev if ev.shipment_id == shipment.id or ev.shipment_id is None]
    return ShipmentResponse(
        id=shipment.id,
        seller_id=shipment.seller_id,
        method=shipment.method,
        fee_minor=shipment.fee_minor,
        tracking_ref=shipment.tracking_ref,
        status=shipment.status,
        accepted_at=shipment.accepted_at,
        dispatched_at=shipment.dispatched_at,
        delivered_at=shipment.delivered_at,
        cancelled_at=shipment.cancelled_at,
        events=[to_shipment_event_response(ev, shipment.status.value) for ev in scoped],
    )


def derive_shipment_status(seller_items: list[OrderItem]) -> ShipmentStatus:
    statuses = [i.status for i in seller_items]
    if not statuses:
        return ShipmentStatus.PENDING

    terminal = {ItemStatus.DELIVERED, ItemStatus.CANCELLED, ItemStatus.REFUNDED}
    if all(s in terminal for s in statuses):
        if any(i.delivered_at is not None for i in seller_items):
            return ShipmentStatus.DELIVERED
        return ShipmentStatus.CANCELLED

    if any(s == ItemStatus.DISPATCHED for s in statuses):
        return ShipmentStatus.DISPATCHED
    if any(s == ItemStatus.PREPARING for s in statuses):
        return ShipmentStatus.PREPARING
    if any(s == ItemStatus.ACCEPTED for s in statuses):
        return ShipmentStatus.ACCEPTED
    return ShipmentStatus.PENDING


def recompute_order_completion_status(order: Order) -> None:
    """v2 rule (`BUSINESS_RULES.md` §2): any `delivered_at` -> `COMPLETED`, else `CANCELLED`."""
    if order.status not in {OrderStatus.PAID, OrderStatus.COMPLETED}:
        return
    terminal = {ItemStatus.DELIVERED, ItemStatus.CANCELLED, ItemStatus.REFUNDED}
    if order.items and all(i.status in terminal for i in order.items):
        if any(i.delivered_at is not None for i in order.items):
            order.status = OrderStatus.COMPLETED
        else:
            order.status = OrderStatus.CANCELLED
            if order.cancelled_at is None:
                order.cancelled_at = now_utc()


def _apply_shipment_timestamps(shipment: Shipment, new_status: ShipmentStatus) -> None:
    now = now_utc()
    if new_status == ShipmentStatus.ACCEPTED and shipment.accepted_at is None:
        shipment.accepted_at = now
    elif new_status == ShipmentStatus.DISPATCHED and shipment.dispatched_at is None:
        shipment.dispatched_at = now
    elif new_status == ShipmentStatus.DELIVERED and shipment.delivered_at is None:
        shipment.delivered_at = now
    elif new_status == ShipmentStatus.CANCELLED and shipment.cancelled_at is None:
        shipment.cancelled_at = now


def compute_order_delivered_shipment_net_fees(
    shipments: list[Shipment],
    total_processed_delivery_refund_minor: int,
) -> dict[str, int]:
    """Compute net payable `SELLER` delivery fees per `DELIVERED` shipment on an order.

    Cancelled shipments' fees absorb `DELIVERY_FEE` refunds first; only any remaining
    delivery-fee refund above cancelled shipment fees reduces `DELIVERED` shipment fees.
    """
    ordered = sorted(shipments, key=lambda s: (coerce_utc(s.created_at), s.id))
    cancelled_fee_total = sum(s.fee_minor for s in ordered if s.status == ShipmentStatus.CANCELLED)
    excess_refund = max(0, total_processed_delivery_refund_minor - cancelled_fee_total)
    delivered = [
        s for s in ordered if s.method == "SELLER" and s.status == ShipmentStatus.DELIVERED
    ]
    delivered_fee_total = sum(s.fee_minor for s in delivered)

    net_by_shipment: dict[str, int] = {}
    if excess_refund <= 0 or delivered_fee_total <= 0:
        for s in delivered:
            net_by_shipment[s.id] = s.fee_minor
        return net_by_shipment

    remaining_deduction = min(delivered_fee_total, excess_refund)
    remaining_fee_pool = delivered_fee_total
    for s in delivered:
        if remaining_fee_pool <= 0 or remaining_deduction <= 0:
            deducted = 0
        else:
            deducted = min(
                s.fee_minor,
                (remaining_deduction * s.fee_minor + (remaining_fee_pool // 2))
                // remaining_fee_pool,
            )
        net_by_shipment[s.id] = max(0, s.fee_minor - deducted)
        remaining_deduction -= deducted
        remaining_fee_pool -= s.fee_minor
    return net_by_shipment


def compute_delivered_shipment_net_fees(
    db: Session,
    order_ids: list[str],
) -> dict[str, int]:
    """Batch-compute net payable `SELLER` delivery fees keyed by `shipment_id`."""
    if not order_ids:
        return {}
    unique_ids = list(set(order_ids))
    all_shipments = list(
        db.execute(sa.select(Shipment).where(Shipment.order_id.in_(unique_ids))).scalars().all()
    )
    deliv_refunds = db.execute(
        sa.select(Refund.order_id, sa.func.coalesce(sa.func.sum(Refund.amount_minor), 0))
        .where(
            Refund.order_id.in_(unique_ids),
            Refund.kind == RefundKind.DELIVERY_FEE,
            Refund.status == RefundStatus.PROCESSED,
        )
        .group_by(Refund.order_id)
    ).all()
    refunded_by_order = {str(oid): int(amt) for oid, amt in deliv_refunds}

    by_order: dict[str, list[Shipment]] = {}
    for ship in all_shipments:
        by_order.setdefault(ship.order_id, []).append(ship)

    result: dict[str, int] = {}
    for oid, ships in by_order.items():
        result.update(
            compute_order_delivered_shipment_net_fees(ships, refunded_by_order.get(oid, 0))
        )
    return result


def _seller_delivery_fee_earned(
    shipment: Shipment | None,
    order: Order | None = None,
) -> int:
    if (
        shipment is not None
        and shipment.method == "SELLER"
        and shipment.status == ShipmentStatus.DELIVERED
    ):
        if order is not None and order.refunds:
            processed_deliv_refund = sum(
                r.amount_minor
                for r in order.refunds
                if r.kind == RefundKind.DELIVERY_FEE and r.status == RefundStatus.PROCESSED
            )
            net_map = compute_order_delivered_shipment_net_fees(
                list(order.shipments),
                processed_deliv_refund,
            )
            return net_map.get(shipment.id, shipment.fee_minor)
        return shipment.fee_minor
    return 0


def transition_order_item_status(
    db: Session,
    *,
    order_id: str,
    item_id: str,
    data: OrderItemTransitionRequest,
    actor_id: str,
    seller_id_scope: str | None,
    is_admin: bool,
    mailer: Mailer,
) -> Order:
    order = _lock_and_load_full_order(db, order_id)
    if order is None:
        raise NotFoundError("Order not found.")

    if seller_id_scope is not None and not any(i.seller_id == seller_id_scope for i in order.items):
        raise NotFoundError("Order not found.")

    target_item = next((i for i in order.items if i.id == item_id), None)
    if target_item is None:
        raise NotFoundError("Order item not found.")

    if seller_id_scope is not None and target_item.seller_id != seller_id_scope:
        raise NotFoundError("Order item not found.")

    if order.status not in {OrderStatus.PAID, OrderStatus.COMPLETED} or (
        order.payment_status != PaymentStatus.SUCCESS
    ):
        raise ConflictError(
            "Fulfilment status can only be updated after payment is verified.",
            code="ORDER_NOT_PAID",
        )

    old_status = target_item.status
    new_status = data.status
    if new_status == old_status:
        raise ValidationAppError(f"Order item is already in '{old_status}' status.")

    allowed = ALLOWED_ITEM_TRANSITIONS.get(old_status, set())
    if new_status not in allowed:
        raise ValidationAppError(
            f"Cannot transition order item from '{old_status}' to '{new_status}'.",
            code="INVALID_ITEM_TRANSITION",
        )

    now = now_utc()
    if new_status == ItemStatus.CANCELLED:
        inventory_service.release_reserved_stock(db, [target_item])
        line_gross = multiply_minor(target_item.unit_price_minor, target_item.quantity)
        target_item.platform_fee_minor = 0
        has_existing_refund = any(
            r.order_item_id == target_item.id and r.status != RefundStatus.REJECTED
            for r in order.refunds
        )
        if not has_existing_refund:
            payment = next(
                (p for p in order.payments if p.status == PaymentStatus.SUCCESS),
                None,
            )
            reason_text = (
                f"Item cancelled before dispatch"
                f"{': ' + data.note.strip() if data.note and data.note.strip() else ''}"
            )
            item_shipment = next(
                (s for s in order.shipments if s.seller_id == target_item.seller_id),
                None,
            )
            rem_minor = max(0, line_gross - target_item.refunded_minor)
            if rem_minor > 0:
                _execute_cancellation_refund(
                    db,
                    order=order,
                    payment=payment,
                    order_item=target_item,
                    shipment_id=item_shipment.id if item_shipment is not None else None,
                    kind=RefundKind.ITEM,
                    reason_code=RefundReason.SELLER_CANCELLED,
                    amount_minor=rem_minor,
                    reason=reason_text,
                    actor_id=actor_id,
                    actor_role="ADMIN" if is_admin else "SELLER",
                    admin_note=data.note.strip() if is_admin and data.note else None,
                )

    target_item.status = new_status
    if new_status == ItemStatus.DELIVERED:
        target_item.delivered_at = now

    seller_items = [i for i in order.items if i.seller_id == target_item.seller_id]
    shipment = next(
        (s for s in order.shipments if s.seller_id == target_item.seller_id),
        None,
    )
    prev_ship_status = shipment.status.value if shipment is not None else old_status.value
    if shipment is not None:
        if data.tracking_ref is not None and data.tracking_ref.strip():
            shipment.tracking_ref = data.tracking_ref.strip()
        shipment.status = derive_shipment_status(seller_items)
        _apply_shipment_timestamps(shipment, shipment.status)
        if shipment.status == ShipmentStatus.CANCELLED and shipment.fee_minor > 0:
            fee_refund_minor = _cancelled_delivery_fee_budget_minor(order, shipment.fee_minor)
            if fee_refund_minor > 0:
                payment = next(
                    (p for p in order.payments if p.status == PaymentStatus.SUCCESS),
                    None,
                )
                _execute_cancellation_refund(
                    db,
                    order=order,
                    payment=payment,
                    order_item=None,
                    shipment_id=shipment.id,
                    kind=RefundKind.DELIVERY_FEE,
                    reason_code=RefundReason.SELLER_CANCELLED,
                    amount_minor=fee_refund_minor,
                    reason="Delivery fee refund for cancelled shipment.",
                    actor_id=actor_id,
                    actor_role="ADMIN" if is_admin else "SELLER",
                )

    note_suffix = f" — {data.note.strip()}" if data.note and data.note.strip() else ""
    event_type = (
        OrderEventType.ITEM_CANCELLED
        if new_status == ItemStatus.CANCELLED
        else OrderEventType.SHIPMENT_STATUS_CHANGED
    )
    db.add(
        OrderEvent(
            order_id=order.id,
            shipment_id=shipment.id if shipment is not None else None,
            order_item_id=target_item.id,
            type=event_type,
            from_status=prev_ship_status,
            to_status=new_status.value,
            actor_id=actor_id,
            actor_role="ADMIN" if is_admin else "SELLER",
            note=f"{target_item.title_snapshot}: {old_status} → {new_status}{note_suffix}",
        )
    )

    recompute_order_completion_status(order)

    if is_admin:
        record_audit(
            db,
            actor_id=actor_id,
            action="order_item.status_change",
            entity_type="OrderItem",
            entity_id=target_item.id,
            details={
                "orderId": order.id,
                "orderNumber": order.order_number,
                "from": str(old_status),
                "to": str(new_status),
                "note": data.note,
            },
        )

    if new_status in {ItemStatus.DELIVERED, ItemStatus.CANCELLED}:
        notify_seller_sales_changed(db, target_item.seller_id)

    if new_status in {
        ItemStatus.ACCEPTED,
        ItemStatus.DISPATCHED,
        ItemStatus.DELIVERED,
        ItemStatus.CANCELLED,
    }:
        tracking_line = (
            f"\nTracking reference: {shipment.tracking_ref}\n"
            if shipment is not None and shipment.tracking_ref
            else "\n"
        )
        enqueue_email(
            db,
            to_email=order.customer.email,
            subject=(
                f"Order {order.order_number} update: {target_item.title_snapshot} is {new_status}"
            ),
            template="shipment.status_changed",
            body_text=(
                f"Hello {order.customer.name},\n\n"
                f"Your item '{target_item.title_snapshot}' in order {order.order_number} "
                f"is now {new_status}.{tracking_line}"
            ),
            payload={"orderId": order.id, "status": new_status.value},
        )

    if new_status == ItemStatus.CANCELLED and is_admin:
        enqueue_email(
            db,
            to_email=target_item.seller.user.email,
            subject=f"Order {order.order_number}: item '{target_item.title_snapshot}' cancelled",
            template="shipment.cancelled_seller",
            body_text=(
                f"Hello {target_item.seller.shop_name},\n\n"
                f"Item '{target_item.title_snapshot}' in order {order.order_number} "
                "was cancelled by marketplace support.\n"
            ),
            payload={"orderId": order.id, "orderItemId": target_item.id},
        )

    db.flush()

    reloaded = _load_full_order(db, order.id)
    assert reloaded is not None
    return reloaded


def transition_shipment_status(
    db: Session,
    *,
    shipment_id: str,
    to_status: ShipmentStatus,
    tracking_ref: str | None,
    note: str | None,
    actor_id: str,
    seller_id_scope: str | None,
    is_admin: bool,
    mailer: Mailer,
    order_id_scope: str | None = None,
) -> Order:
    """Transition an entire seller `Shipment` and mirror its non-terminal `OrderItem`s (§2)."""
    ship_meta = db.execute(
        sa.select(Shipment.order_id, Shipment.seller_id).where(Shipment.id == shipment_id)
    ).one_or_none()
    if ship_meta is None:
        raise NotFoundError("Shipment not found.")
    ship_order_id, ship_seller_id = ship_meta
    if order_id_scope is not None and ship_order_id != order_id_scope:
        raise NotFoundError("Shipment not found.")
    if seller_id_scope is not None and ship_seller_id != seller_id_scope:
        raise NotFoundError("Shipment not found.")

    order = _lock_and_load_full_order(db, ship_order_id)
    assert order is not None
    shipment = next(s for s in order.shipments if s.id == shipment_id)

    if order.status not in {OrderStatus.PAID, OrderStatus.COMPLETED} or (
        order.payment_status != PaymentStatus.SUCCESS
    ):
        raise ConflictError("Order payment has not been verified.", code="ORDER_NOT_PAID")

    if is_admin and not (note and note.strip()):
        raise ValidationAppError("An admin note is required when overriding shipment status.")

    if to_status == ShipmentStatus.CANCELLED and not is_admin and not (note and note.strip()):
        raise ValidationAppError("A cancellation reason is required.")

    allowed = ALLOWED_SHIPMENT_TRANSITIONS.get(shipment.status, set())
    if to_status not in allowed:
        raise ConflictError(
            f"Cannot transition shipment from '{shipment.status}' to '{to_status}'.",
            code="INVALID_STATE_TRANSITION",
        )

    old_ship_status = shipment.status
    now = now_utc()
    seller_items = [
        i
        for i in order.items
        if i.seller_id == shipment.seller_id
        and i.status not in {ItemStatus.CANCELLED, ItemStatus.REFUNDED, ItemStatus.DELIVERED}
    ]

    if to_status == ShipmentStatus.CANCELLED:
        inventory_service.release_reserved_stock(db, seller_items)
        payment = next((p for p in order.payments if p.status == PaymentStatus.SUCCESS), None)
        for item in seller_items:
            line_gross = multiply_minor(item.unit_price_minor, item.quantity)
            has_existing_refund = any(
                r.order_item_id == item.id and r.status != RefundStatus.REJECTED
                for r in order.refunds
            )
            rem = max(0, line_gross - item.refunded_minor)
            item.status = ItemStatus.CANCELLED
            item.platform_fee_minor = 0
            if rem > 0 and not has_existing_refund:
                _execute_cancellation_refund(
                    db,
                    order=order,
                    payment=payment,
                    order_item=item,
                    shipment_id=shipment.id,
                    kind=RefundKind.ITEM,
                    reason_code=RefundReason.SELLER_CANCELLED,
                    amount_minor=rem,
                    reason=note.strip() if note else "Shipment cancelled before dispatch.",
                    actor_id=actor_id,
                    actor_role="ADMIN" if is_admin else "SELLER",
                    admin_note=note.strip() if is_admin and note else None,
                )
        shipment.status = ShipmentStatus.CANCELLED
        fee_refund_minor = _cancelled_delivery_fee_budget_minor(order, shipment.fee_minor)
        if fee_refund_minor > 0:
            _execute_cancellation_refund(
                db,
                order=order,
                payment=payment,
                order_item=None,
                shipment_id=shipment.id,
                kind=RefundKind.DELIVERY_FEE,
                reason_code=RefundReason.SELLER_CANCELLED,
                amount_minor=fee_refund_minor,
                reason="Delivery fee refund for cancelled shipment.",
                actor_id=actor_id,
                actor_role="ADMIN" if is_admin else "SELLER",
            )
    else:
        mapped_item_status = ItemStatus(to_status.value)
        for item in seller_items:
            item.status = mapped_item_status
            if mapped_item_status == ItemStatus.DELIVERED:
                item.delivered_at = now

    if tracking_ref is not None and tracking_ref.strip():
        shipment.tracking_ref = tracking_ref.strip()
    shipment.status = to_status
    _apply_shipment_timestamps(shipment, to_status)

    db.add(
        OrderEvent(
            order_id=order.id,
            shipment_id=shipment.id,
            type=OrderEventType.SHIPMENT_STATUS_CHANGED,
            from_status=old_ship_status.value,
            to_status=to_status.value,
            actor_id=actor_id,
            actor_role="ADMIN" if is_admin else "SELLER",
            note=note.strip()
            if note and note.strip()
            else f"Shipment {old_ship_status} → {to_status}",
        )
    )

    recompute_order_completion_status(order)

    if is_admin:
        record_audit(
            db,
            actor_id=actor_id,
            action="shipment.status_override",
            entity_type="Shipment",
            entity_id=shipment.id,
            details={
                "orderId": order.id,
                "from": old_ship_status.value,
                "to": to_status.value,
                "note": note,
            },
        )

    if to_status in {ShipmentStatus.DELIVERED, ShipmentStatus.CANCELLED}:
        notify_seller_sales_changed(db, shipment.seller_id)

    if to_status in {
        ShipmentStatus.ACCEPTED,
        ShipmentStatus.DISPATCHED,
        ShipmentStatus.DELIVERED,
        ShipmentStatus.CANCELLED,
    }:
        tracking_line = (
            f"\nTracking reference: {shipment.tracking_ref}\n" if shipment.tracking_ref else "\n"
        )
        enqueue_email(
            db,
            to_email=order.customer.email,
            subject=f"Order {order.order_number} shipment update: {to_status.value}",
            template="shipment.status_changed",
            body_text=(
                f"Hello {order.customer.name},\n\n"
                f"A shipment in your order {order.order_number} is now {to_status.value}."
                f"{tracking_line}"
            ),
            payload={"orderId": order.id, "shipmentId": shipment.id, "status": to_status.value},
        )
        if to_status == ShipmentStatus.CANCELLED and is_admin and seller_items:
            enqueue_email(
                db,
                to_email=seller_items[0].seller.user.email,
                subject=f"Order {order.order_number} shipment cancelled",
                template="shipment.cancelled_seller",
                body_text=(
                    f"Hello {seller_items[0].seller.shop_name},\n\n"
                    f"Your shipment in order {order.order_number} was cancelled.\n"
                ),
                payload={"orderId": order.id, "shipmentId": shipment.id},
            )

    db.flush()

    reloaded = _load_full_order(db, order.id)
    assert reloaded is not None
    return reloaded


def expire_unaccepted_shipments(
    db: Session,
    *,
    payment_provider: PaymentProvider | None = None,
    resolve_provider: Callable[[str], PaymentProvider] | None = None,
) -> int:
    """Cancel & refund shipments still `PENDING` past `fulfilment.acceptWithinHours` (AT-20)."""
    sla_hours = settings_service.get_setting_value(db, "fulfilment.acceptWithinHours")
    if sla_hours is None:
        return 0
    cutoff = now_utc() - timedelta(hours=int(sla_hours))

    stmt = (
        sa.select(Shipment.id, Shipment.order_id)
        .join(Order, Shipment.order_id == Order.id)
        .where(
            Shipment.status == ShipmentStatus.PENDING,
            Order.status == OrderStatus.PAID,
            Order.payment_status == PaymentStatus.SUCCESS,
            Shipment.created_at <= cutoff,
        )
    )
    stale_refs = list(db.execute(stmt).all())
    if not stale_refs:
        return 0

    now = now_utc()
    processed_count = 0
    for stale_id, stale_order_id in stale_refs:
        order = _lock_and_load_full_order(db, stale_order_id)
        if order is None:
            continue
        shipment = next((s for s in order.shipments if s.id == stale_id), None)
        if shipment is None or shipment.status != ShipmentStatus.PENDING:
            continue

        seller_items = [
            i
            for i in order.items
            if i.seller_id == shipment.seller_id and i.status == ItemStatus.PENDING
        ]
        inventory_service.release_reserved_stock(db, seller_items)
        payment = next((p for p in order.payments if p.status == PaymentStatus.SUCCESS), None)

        for item in seller_items:
            line_gross = multiply_minor(item.unit_price_minor, item.quantity)
            existing_pending_minor = sum(
                r.amount_minor
                for r in order.refunds
                if r.order_item_id == item.id
                and r.kind == RefundKind.ITEM
                and r.status == RefundStatus.PENDING_MANUAL
            )
            rem = max(0, line_gross - item.refunded_minor - existing_pending_minor)
            item.status = ItemStatus.CANCELLED
            item.platform_fee_minor = 0
            if rem > 0:
                _execute_cancellation_refund(
                    db,
                    order=order,
                    payment=payment,
                    order_item=item,
                    shipment_id=shipment.id,
                    kind=RefundKind.ITEM,
                    reason_code=RefundReason.SLA_EXPIRED,
                    amount_minor=rem,
                    reason=f"Seller acceptance SLA ({sla_hours}h) expired; automatic refund.",
                    actor_id=None,
                    actor_role="SYSTEM",
                    payment_provider=payment_provider,
                    resolve_provider=resolve_provider,
                )

        shipment.status = ShipmentStatus.CANCELLED
        shipment.cancelled_at = now
        fee_refund_minor = _cancelled_delivery_fee_budget_minor(order, shipment.fee_minor)
        if fee_refund_minor > 0:
            _execute_cancellation_refund(
                db,
                order=order,
                payment=payment,
                order_item=None,
                shipment_id=shipment.id,
                kind=RefundKind.DELIVERY_FEE,
                reason_code=RefundReason.SLA_EXPIRED,
                amount_minor=fee_refund_minor,
                reason=f"Delivery fee refund after {sla_hours}h seller acceptance SLA expiry.",
                actor_id=None,
                actor_role="SYSTEM",
                payment_provider=payment_provider,
                resolve_provider=resolve_provider,
            )

        db.add(
            OrderEvent(
                order_id=order.id,
                shipment_id=shipment.id,
                type=OrderEventType.SHIPMENT_STATUS_CHANGED,
                from_status=ShipmentStatus.PENDING.value,
                to_status=ShipmentStatus.CANCELLED.value,
                actor_id=None,
                actor_role="SYSTEM",
                note=f"Cancelled automatically after {sla_hours}h seller acceptance SLA.",
            )
        )
        recompute_order_completion_status(order)
        notify_seller_sales_changed(db, shipment.seller_id)

        enqueue_email(
            db,
            to_email=order.customer.email,
            subject=f"Order {order.order_number} shipment cancelled (SLA) & refunded",
            template="shipment.sla_expired_customer",
            body_text=(
                f"Hello {order.customer.name},\n\n"
                f"A shipment in order {order.order_number} was not accepted within {sla_hours}h "
                "and has been cancelled and refunded.\n"
            ),
            payload={"orderId": order.id, "shipmentId": shipment.id},
        )
        if seller_items:
            seller_user = seller_items[0].seller.user
            enqueue_email(
                db,
                to_email=seller_user.email,
                subject=f"Order {order.order_number} cancelled due to {sla_hours}h acceptance SLA",
                template="shipment.sla_expired_seller",
                body_text=(
                    f"Hello {seller_items[0].seller.shop_name},\n\n"
                    f"Your shipment in order {order.order_number} exceeded the {sla_hours}h "
                    "acceptance window and was cancelled.\n"
                ),
                payload={"orderId": order.id, "shipmentId": shipment.id},
            )
        processed_count += 1
        db.flush()

    return processed_count


# ---------- Seller Order Inbox & Detail ----------
def _build_seller_order_detail(order: Order, seller_id: str) -> SellerOrderDetailResponse:
    seller_items = [i for i in order.items if i.seller_id == seller_id]
    seller_item_ids = {i.id for i in seller_items}
    gross = sum(multiply_minor(i.unit_price_minor, i.quantity) for i in seller_items)
    refunded = sum(i.refunded_minor for i in seller_items)
    fees = sum(i.platform_fee_minor for i in seller_items)

    shipment = next((s for s in order.shipments if s.seller_id == seller_id), None)
    deliv_earned = _seller_delivery_fee_earned(shipment, order)
    net = max(0, (gross - refunded) - fees) + deliv_earned

    seller_refunds = [
        to_refund_response(r, order.order_number)
        for r in sorted(order.refunds, key=lambda x: (coerce_utc(x.created_at), x.id))
        if r.order_item_id in seller_item_ids
    ]
    ordered_events = sorted(order.events, key=lambda e: (coerce_utc(e.created_at), e.id))
    scoped_events = [
        to_order_event_response(ev)
        for ev in ordered_events
        if (shipment is not None and ev.shipment_id == shipment.id) or ev.shipment_id is None
    ]

    safe_shipping_address = {
        k: v for k, v in (order.shipping_address or {}).items() if k.lower() != "email"
    }

    return SellerOrderDetailResponse(
        order_id=order.id,
        order_number=order.order_number,
        order_status=order.status,
        payment_status=order.payment_status,
        shipping_address=safe_shipping_address,
        customer_note=order.customer_note,
        placed_at=order.placed_at,
        seller_gross_minor=gross,
        seller_refunded_minor=refunded,
        seller_fee_minor=fees,
        seller_delivery_fee_minor=deliv_earned,
        seller_net_minor=net,
        items=[_to_item_response(i) for i in seller_items],
        shipment=_to_shipment_response(shipment, order.events) if shipment is not None else None,
        events=scoped_events,
        refunds=seller_refunds,
    )


def list_seller_orders(
    db: Session,
    *,
    seller_id: str,
    item_status: ItemStatus | None = None,
) -> list[SellerOrderSummaryResponse]:
    subq = sa.select(OrderItem.order_id).where(OrderItem.seller_id == seller_id)
    if item_status is not None:
        subq = subq.where(OrderItem.status == item_status)

    stmt = (
        sa.select(Order)
        .options(
            selectinload(Order.items).joinedload(OrderItem.seller),
            selectinload(Order.shipments),
            selectinload(Order.refunds),
        )
        .where(
            Order.id.in_(subq),
            Order.status.in_([OrderStatus.PAID, OrderStatus.COMPLETED, OrderStatus.CANCELLED]),
            Order.payment_status == PaymentStatus.SUCCESS,
        )
        .order_by(Order.placed_at.desc(), Order.id.asc())
    )
    orders = list(db.execute(stmt).scalars().unique().all())

    results: list[SellerOrderSummaryResponse] = []
    for order in orders:
        seller_items = [i for i in order.items if i.seller_id == seller_id]
        gross = sum(multiply_minor(i.unit_price_minor, i.quantity) for i in seller_items)
        refunded = sum(i.refunded_minor for i in seller_items)
        fees = sum(i.platform_fee_minor for i in seller_items)
        shipment = next((s for s in order.shipments if s.seller_id == seller_id), None)
        deliv_earned = _seller_delivery_fee_earned(shipment, order)
        results.append(
            SellerOrderSummaryResponse(
                order_id=order.id,
                shipment_id=shipment.id if shipment is not None else None,
                order_number=order.order_number,
                order_status=order.status,
                payment_status=order.payment_status,
                seller_item_count=sum(i.quantity for i in seller_items),
                seller_gross_minor=gross,
                seller_refunded_minor=refunded,
                seller_fee_minor=fees,
                seller_delivery_fee_minor=deliv_earned,
                seller_net_minor=max(0, (gross - refunded) - fees) + deliv_earned,
                shipment_status=str(shipment.status) if shipment is not None else None,
                placed_at=order.placed_at,
            )
        )
    return results


def get_seller_order_detail(
    db: Session,
    *,
    order_id: str,
    seller_id: str,
) -> SellerOrderDetailResponse:
    # Accept either `order_id` OR `shipment_id` transparently (`API.md` §2)
    order = _load_full_order(db, order_id)
    if order is None:
        ship = db.get(Shipment, order_id)
        if ship is not None:
            order = _load_full_order(db, ship.order_id)
    if order is None:
        raise NotFoundError("Order not found.")
    if not any(i.seller_id == seller_id for i in order.items):
        raise NotFoundError("Order not found.")
    return _build_seller_order_detail(order, seller_id)


# ---------- Admin Order List & Detail ----------
def to_admin_order_detail(order: Order) -> AdminOrderDetailResponse:
    ordered_shipments = sorted(order.shipments, key=lambda s: (coerce_utc(s.created_at), s.id))
    ordered_refunds = sorted(order.refunds, key=lambda r: (coerce_utc(r.created_at), r.id))
    ordered_events = sorted(order.events, key=lambda e: (coerce_utc(e.created_at), e.id))
    return AdminOrderDetailResponse(
        id=order.id,
        order_number=order.order_number,
        customer_id=order.customer_id,
        customer_name=order.customer.name,
        customer_email=order.customer.email,
        status=order.status,
        payment_status=order.payment_status,
        subtotal_minor=order.subtotal_minor,
        delivery_fee_minor=order.delivery_fee_minor,
        discount_minor=order.discount_minor,
        total_minor=order.total_minor,
        currency=order.currency,
        shipping_address=order.shipping_address,
        customer_note=order.customer_note,
        placed_at=order.placed_at,
        items=[_to_item_response(i) for i in order.items],
        shipments=[_to_shipment_response(s, order.events) for s in ordered_shipments],
        events=[to_order_event_response(ev) for ev in ordered_events],
        refunds=[to_refund_response(r, order.order_number) for r in ordered_refunds],
    )


def list_admin_orders(
    db: Session,
    *,
    status: OrderStatus | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AdminOrderSummaryResponse], int]:
    filters: list[sa.ColumnElement[bool]] = []
    if status is not None:
        filters.append(Order.status == status)
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            sa.or_(
                sa.func.lower(Order.order_number).like(pattern),
                sa.func.lower(User.name).like(pattern),
                sa.func.lower(User.email).like(pattern),
            )
        )

    total = int(
        db.execute(
            sa.select(sa.func.count(Order.id))
            .join(User, Order.customer_id == User.id)
            .where(*filters)
        ).scalar_one()
    )
    stmt = (
        sa.select(Order)
        .join(User, Order.customer_id == User.id)
        .options(joinedload(Order.customer), selectinload(Order.items), selectinload(Order.refunds))
        .where(*filters)
        .order_by(Order.placed_at.desc(), Order.id.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().unique().all())

    summaries = [
        AdminOrderSummaryResponse(
            id=o.id,
            order_number=o.order_number,
            customer_id=o.customer_id,
            customer_name=o.customer.name,
            customer_email=o.customer.email,
            status=o.status,
            payment_status=o.payment_status,
            subtotal_minor=o.subtotal_minor,
            delivery_fee_minor=o.delivery_fee_minor,
            total_minor=o.total_minor,
            refunded_minor=sum(
                r.amount_minor for r in o.refunds if r.status == RefundStatus.PROCESSED
            )
            or sum(i.refunded_minor for i in o.items),
            item_count=sum(i.quantity for i in o.items),
            placed_at=o.placed_at,
        )
        for o in rows
    ]
    return summaries, total


def get_admin_order_detail(db: Session, order_id: str) -> AdminOrderDetailResponse:
    order = _load_full_order(db, order_id)
    if order is None:
        raise NotFoundError("Order not found.")
    return to_admin_order_detail(order)


# ---------- Seller Dashboard ----------
def get_seller_dashboard(db: Session, seller: SellerProfile) -> SellerDashboardResponse:
    delivered_stmt = (
        sa.select(OrderItem)
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            OrderItem.seller_id == seller.id,
            Order.payment_status == PaymentStatus.SUCCESS,
            OrderItem.delivered_at.is_not(None),
        )
    )
    delivered_items = list(db.execute(delivered_stmt).scalars().all())

    gross_delivered = sum(multiply_minor(i.unit_price_minor, i.quantity) for i in delivered_items)
    refunded_delivered = sum(i.refunded_minor for i in delivered_items)
    net_delivered = max(0, gross_delivered - refunded_delivered)
    platform_fees = sum(i.platform_fee_minor for i in delivered_items)

    delivered_seller_shipments = list(
        db.execute(
            sa.select(Shipment)
            .join(Order, Shipment.order_id == Order.id)
            .where(
                Shipment.seller_id == seller.id,
                Shipment.method == "SELLER",
                Shipment.status == ShipmentStatus.DELIVERED,
                Order.payment_status == PaymentStatus.SUCCESS,
            )
        )
        .scalars()
        .all()
    )
    net_shipment_fees: dict[str, int] = {}
    if delivered_seller_shipments:
        order_ids = list({s.order_id for s in delivered_seller_shipments})
        net_shipment_fees = compute_delivered_shipment_net_fees(db, order_ids)
    delivery_fees_earned = sum(
        net_shipment_fees.get(s.id, s.fee_minor) for s in delivered_seller_shipments
    )

    estimated_net_earnings = max(0, net_delivered - platform_fees) + delivery_fees_earned

    completed_order_ids = {
        i.order_id
        for i in delivered_items
        if multiply_minor(i.unit_price_minor, i.quantity) - i.refunded_minor > 0
    }

    pending_items_count = int(
        db.execute(
            sa.select(sa.func.count(OrderItem.id))
            .join(Order, OrderItem.order_id == Order.id)
            .where(
                OrderItem.seller_id == seller.id,
                Order.status == OrderStatus.PAID,
                Order.payment_status == PaymentStatus.SUCCESS,
                OrderItem.status.in_(
                    [
                        ItemStatus.PENDING,
                        ItemStatus.ACCEPTED,
                        ItemStatus.PREPARING,
                        ItemStatus.DISPATCHED,
                    ]
                ),
            )
        ).scalar_one()
    )

    awaiting_acceptance_count = int(
        db.execute(
            sa.select(sa.func.count(Shipment.id))
            .join(Order, Shipment.order_id == Order.id)
            .where(
                Shipment.seller_id == seller.id,
                Order.status == OrderStatus.PAID,
                Order.payment_status == PaymentStatus.SUCCESS,
                Shipment.status == ShipmentStatus.PENDING,
            )
        ).scalar_one()
    )

    paid_payouts = int(
        db.execute(
            sa.select(sa.func.coalesce(sa.func.sum(Payout.amount_minor), 0)).where(
                Payout.seller_id == seller.id,
                Payout.status == PayoutStatus.PAID,
            )
        ).scalar_one()
    )
    pending_payouts = int(
        db.execute(
            sa.select(sa.func.coalesce(sa.func.sum(Payout.amount_minor), 0)).where(
                Payout.seller_id == seller.id,
                Payout.status == PayoutStatus.PENDING,
            )
        ).scalar_one()
    )
    available_balance = max(0, estimated_net_earnings - paid_payouts - pending_payouts)

    open_enquiries = int(
        db.execute(
            sa.select(sa.func.count(Enquiry.id)).where(
                Enquiry.seller_id == seller.id,
                Enquiry.status == EnquiryStatus.OPEN,
            )
        ).scalar_one()
    )

    low_stock_rows = list(
        db.execute(
            sa.select(Product)
            .where(
                Product.seller_id == seller.id,
                Product.deleted_at.is_(None),
                Product.status.in_([ProductStatus.PUBLISHED, ProductStatus.PAUSED]),
                Product.stock <= 2,
            )
            .order_by(Product.stock.asc(), Product.title.asc())
        )
        .scalars()
        .all()
    )

    return SellerDashboardResponse(
        gross_delivered_sales_minor=gross_delivered,
        refunded_delivered_minor=refunded_delivered,
        net_delivered_sales_minor=net_delivered,
        platform_fees_minor=platform_fees,
        delivery_fees_earned_minor=delivery_fees_earned,
        estimated_net_earnings_minor=estimated_net_earnings,
        paid_payouts_minor=paid_payouts,
        pending_payouts_minor=pending_payouts,
        available_balance_minor=available_balance,
        completed_orders_count=len(completed_order_ids),
        pending_items_count=pending_items_count,
        awaiting_acceptance_count=awaiting_acceptance_count,
        open_enquiries_count=open_enquiries,
        low_stock_products=[
            LowStockProductItem(
                id=p.id,
                title=p.title,
                slug=p.slug,
                stock=p.stock,
                status=p.status,
            )
            for p in low_stock_rows
        ],
    )

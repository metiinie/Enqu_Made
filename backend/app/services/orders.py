"""Checkout, server-side re-pricing, per-seller shipments, `OrderEvent` log, and cancellation."""

import hashlib
import json
import secrets
from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import get_settings
from app.core.dates import coerce_utc, now_utc, to_eat
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationAppError,
    assert_owns,
)
from app.core.money import CURRENCY, add_minor, compute_listing_price_minor, etb, multiply_minor
from app.models.catalogue import Product
from app.models.commerce import (
    Cart,
    CartItem,
    Order,
    OrderEvent,
    OrderItem,
    Payment,
    Refund,
    Shipment,
)
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    ProductStatus,
    RefundKind,
    RefundReason,
    RefundStatus,
    SellerStatus,
    ShipmentStatus,
    UserStatus,
)
from app.models.seller import SellerProfile
from app.models.user import User
from app.providers.payments import get_payment_provider, get_payment_provider_by_name
from app.providers.payments.types import CheckoutInput, PaymentProvider
from app.schemas.orders import (
    CheckoutCreatedResponse,
    CheckoutQuoteLineResponse,
    CheckoutQuoteResponse,
    CheckoutQuoteShipmentResponse,
    CheckoutSubmitRequest,
    OrderDetailResponse,
    OrderEventResponse,
    OrderItemResponse,
    OrderRefundSummaryResponse,
    OrderSummaryResponse,
    ShipmentEventResponse,
    ShipmentResponse,
)
from app.services import addresses as addresses_service
from app.services import admin_notifications as admin_notifications_service
from app.services import inventory as inventory_service
from app.services import products as products_service
from app.services import settings as settings_service
from app.services.emails import enqueue_email

_CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def _load_order_with_relations(db: Session, order_id: str) -> Order | None:
    stmt = (
        sa.select(Order)
        .options(
            joinedload(Order.customer),
            selectinload(Order.items).joinedload(OrderItem.seller).joinedload(SellerProfile.user),
            selectinload(Order.items).selectinload(OrderItem.review),
            selectinload(Order.payments),
            selectinload(Order.shipments).selectinload(Shipment.events),
            selectinload(Order.events),
            selectinload(Order.refunds),
        )
        .where(Order.id == order_id)
    )
    return db.execute(stmt).scalar_one_or_none()


def to_order_event_response(ev: OrderEvent) -> OrderEventResponse:
    return OrderEventResponse(
        id=ev.id,
        order_id=ev.order_id,
        shipment_id=ev.shipment_id,
        order_item_id=ev.order_item_id,
        type=ev.type,
        from_status=ev.from_status,
        to_status=ev.to_status,
        actor_id=ev.actor_id,
        actor_role=ev.actor_role,
        note=ev.note,
        created_at=ev.created_at,
    )


def to_shipment_event_response(
    ev: OrderEvent, fallback_status: str = "PENDING"
) -> ShipmentEventResponse:
    return ShipmentEventResponse(
        id=ev.id,
        status=ev.to_status or fallback_status,
        type=ev.type,
        from_status=ev.from_status,
        to_status=ev.to_status,
        note=ev.note,
        actor_id=ev.actor_id,
        actor_role=ev.actor_role,
        created_at=ev.created_at,
    )


def to_order_summary_response(order: Order) -> OrderSummaryResponse:
    total_units = sum(i.quantity for i in order.items)
    return OrderSummaryResponse(
        id=order.id,
        order_number=order.order_number,
        status=order.status,
        payment_status=order.payment_status,
        subtotal_minor=order.subtotal_minor,
        delivery_fee_minor=order.delivery_fee_minor,
        discount_minor=order.discount_minor,
        total_minor=order.total_minor,
        currency=order.currency,
        item_count=total_units,
        placed_at=order.placed_at,
        reserved_until=order.reserved_until,
    )


def to_order_detail_response(order: Order) -> OrderDetailResponse:
    sorted_payments = sorted(order.payments, key=lambda p: (coerce_utc(p.created_at), p.id))
    latest_payment = sorted_payments[-1] if sorted_payments else None
    latest_tx_ref = latest_payment.tx_ref if latest_payment else None
    latest_provider = latest_payment.provider if latest_payment else None
    ordered_shipments = sorted(order.shipments, key=lambda s: (coerce_utc(s.created_at), s.id))
    ordered_events = sorted(order.events, key=lambda e: (coerce_utc(e.created_at), e.id))
    return OrderDetailResponse(
        id=order.id,
        order_number=order.order_number,
        customer_id=order.customer_id,
        status=order.status,
        payment_status=order.payment_status,
        subtotal_minor=order.subtotal_minor,
        delivery_fee_minor=order.delivery_fee_minor,
        discount_minor=order.discount_minor,
        total_minor=order.total_minor,
        currency=order.currency,
        shipping_address=order.shipping_address,
        customer_note=order.customer_note,
        reserved_until=order.reserved_until,
        placed_at=order.placed_at,
        tx_ref=latest_tx_ref,
        payment_provider=latest_provider,
        items=[
            OrderItemResponse(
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
                review_id=item.review.id if item.review is not None else None,
                review_product_stars=(
                    item.review.product_stars if item.review is not None else None
                ),
                review_seller_stars=(item.review.seller_stars if item.review is not None else None),
                review_body=item.review.body if item.review is not None else None,
            )
            for item in order.items
        ],
        shipments=[
            ShipmentResponse(
                id=s.id,
                seller_id=s.seller_id,
                method=s.method,
                fee_minor=s.fee_minor,
                tracking_ref=s.tracking_ref,
                status=s.status,
                accepted_at=s.accepted_at,
                dispatched_at=s.dispatched_at,
                delivered_at=s.delivered_at,
                cancelled_at=s.cancelled_at,
                events=[
                    to_shipment_event_response(ev, s.status.value)
                    for ev in ordered_events
                    if ev.shipment_id == s.id or ev.shipment_id is None
                ],
            )
            for s in ordered_shipments
        ],
        events=[to_order_event_response(ev) for ev in ordered_events],
        refunds=[
            OrderRefundSummaryResponse(
                id=r.id,
                order_item_id=r.order_item_id,
                kind=r.kind,
                reason_code=r.reason_code,
                amount_minor=r.amount_minor,
                reason=r.reason,
                status=r.status,
                created_at=r.created_at,
                processed_at=r.processed_at,
            )
            for r in sorted(order.refunds, key=lambda rf: (coerce_utc(rf.created_at), rf.id))
        ],
    )


def _check_email_verification_if_required(db: Session, user: User) -> None:
    require_verified = bool(
        settings_service.get_setting_value(db, "auth.requireVerifiedEmailForCheckout")
    )
    if require_verified and user.email_verified_at is None:
        raise ForbiddenError(
            "Please verify your email address before checking out.",
            code="EMAIL_NOT_VERIFIED",
        )


def _load_validated_cart_lines(db: Session, user_id: str) -> list[tuple[Product, int]]:
    stmt = (
        sa.select(Cart)
        .options(
            selectinload(Cart.items)
            .joinedload(CartItem.product)
            .options(
                joinedload(Product.seller).joinedload(SellerProfile.user),
                joinedload(Product.category),
            )
        )
        .where(Cart.user_id == user_id)
    )
    cart = db.execute(stmt).scalar_one_or_none()
    if cart is None or len(cart.items) == 0:
        raise ValidationAppError("Your cart is empty.", code="EMPTY_CART")

    lines: list[tuple[Product, int]] = []
    for ci in cart.items:
        product = ci.product
        if (
            product.deleted_at is not None
            or product.status != ProductStatus.PUBLISHED
            or product.seller.status != SellerStatus.APPROVED
            or product.seller.user.status != UserStatus.ACTIVE
            or not product.category.is_active
        ):
            raise ConflictError(
                f"'{product.title}' is no longer available. Please remove it from your cart.",
                code="PRODUCT_UNAVAILABLE",
            )
        if product.seller.user_id == user_id:
            raise ConflictError(
                "You cannot check out items from your own shop.",
                code="SELF_PURCHASE_BLOCKED",
            )
        if ci.quantity > product.stock:
            raise ConflictError(
                f"Only {product.stock} unit(s) of '{product.title}' remain in stock.",
                code="STOCK_INSUFFICIENT",
            )
        lines.append((product, ci.quantity))
    return lines


def quote_checkout(
    db: Session,
    *,
    user_id: str,
    address_id: str,
) -> CheckoutQuoteResponse:
    user = db.get(User, user_id)
    if user is not None:
        _check_email_verification_if_required(db, user)
    address = addresses_service.get_user_address(db, address_id=address_id, user_id=user_id)
    lines = _load_validated_cart_lines(db, user_id)
    zone = addresses_service.find_delivery_zone_for_city(db, address.city)
    delivery_mode = str(settings_service.get_setting_value(db, "delivery.mode"))
    commission_bps = products_service.get_commission_bps(db)

    subtotal = add_minor(
        *(
            multiply_minor(compute_listing_price_minor(p.price_minor, commission_bps), qty)
            for p, qty in lines
        )
    )
    by_seller: dict[str, tuple[str, int]] = {}
    quote_lines: list[CheckoutQuoteLineResponse] = []
    warnings: list[str] = []

    for prod, qty in lines:
        quote_lines.append(
            CheckoutQuoteLineResponse(
                product_id=prod.id,
                title=prod.title,
                unit_price_minor=compute_listing_price_minor(prod.price_minor, commission_bps),
                quantity=qty,
                seller_id=prod.seller_id,
                lead_time_days=prod.lead_time_days,
            )
        )
        lead = prod.lead_time_days or 0
        prev_shop, prev_lead = by_seller.get(prod.seller_id, (prod.seller.shop_name, 0))
        by_seller[prod.seller_id] = (prev_shop, max(prev_lead, lead))
        if prod.lead_time_days:
            warnings.append(
                f"'{prod.title}' is made to order (~{prod.lead_time_days} day(s) preparation)."
            )

    shipment_count = len(by_seller)
    delivery_fee = multiply_minor(zone.fee_minor, shipment_count)
    total = add_minor(subtotal, delivery_fee)

    quote_shipments = [
        CheckoutQuoteShipmentResponse(
            seller_id=sid,
            shop_name=shop_name,
            fee_minor=zone.fee_minor,
            method=delivery_mode,
            estimate=f"{3 + max_lead}-{5 + max_lead} days" if max_lead > 0 else "3-5 days",
        )
        for sid, (shop_name, max_lead) in sorted(by_seller.items())
    ]

    return CheckoutQuoteResponse(
        lines=quote_lines,
        shipments=quote_shipments,
        subtotal_minor=subtotal,
        shipment_count=shipment_count,
        fee_per_shipment_minor=zone.fee_minor,
        delivery_fee_minor=delivery_fee,
        discount_minor=0,
        total_minor=total,
        currency=CURRENCY,
        delivery_mode=delivery_mode,
        zone_name=zone.name,
        warnings=warnings,
    )


def _generate_order_number(db: Session) -> str:
    """Generate unique `EM-YYMMDD-XXXXXX` order number (`BUSINESS_RULES.md` §17)."""
    eat_date = to_eat(now_utc()).strftime("%y%m%d")
    for _ in range(10):
        suffix = "".join(secrets.choice(_CROCKFORD_ALPHABET) for _ in range(6))
        candidate = f"EM-{eat_date}-{suffix}"
        exists = db.execute(
            sa.select(Order.id).where(Order.order_number == candidate)
        ).scalar_one_or_none()
        if exists is None:
            return candidate
    return f"EM-{eat_date}-{secrets.token_hex(4).upper()[:6]}"


def _compute_checkout_payload_hash(address_id: str, customer_note: str | None) -> str:
    canonical = json.dumps(
        {"addressId": address_id.strip(), "customerNote": (customer_note or "").strip()},
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def create_checkout_order(
    db: Session,
    *,
    user: User,
    data: CheckoutSubmitRequest,
    payment_provider: PaymentProvider,
) -> CheckoutCreatedResponse:
    cleaned_idem = data.idempotency_key.strip()
    payload_hash = _compute_checkout_payload_hash(data.address_id, data.customer_note)

    # Serialize concurrent checkouts per customer (PostgreSQL single-row lock, zero joins)
    # so duplicate idempotencyKey submissions and maxPendingOrders cannot race.
    db.execute(sa.select(User.id).where(User.id == user.id).with_for_update()).scalar_one()

    existing_order = db.execute(
        sa.select(Order).where(
            Order.customer_id == user.id,
            Order.idempotency_key == cleaned_idem,
        )
    ).scalar_one_or_none()

    app_settings = get_settings()
    return_url = f"{app_settings.frontend_url.rstrip('/')}/checkout/result"
    webhook_url = (
        f"{app_settings.backend_url.rstrip('/')}/api/v1/payments/webhook/{payment_provider.name}"
    )

    if existing_order is not None:
        if existing_order.idempotency_hash and existing_order.idempotency_hash != payload_hash:
            raise ConflictError(
                "This idempotency key was already used with different checkout parameters.",
                code="IDEMPOTENCY_CONFLICT",
            )
        loaded_existing = _load_order_with_relations(db, existing_order.id)
        assert loaded_existing is not None
        payment = loaded_existing.payments[-1]
        if loaded_existing.status == OrderStatus.PENDING_PAYMENT:
            checkout_res = payment_provider.create_checkout(
                CheckoutInput(
                    order_id=loaded_existing.id,
                    tx_ref=payment.tx_ref,
                    amount_minor=loaded_existing.total_minor,
                    currency="ETB",
                    customer_name=user.name,
                    customer_email=user.email,
                    customer_phone=user.phone,
                    return_url=return_url,
                    webhook_url=webhook_url,
                )
            )
            url = checkout_res.checkout_url
        else:
            url = f"{return_url}?txRef={payment.tx_ref}&provider={payment.provider}"
        return CheckoutCreatedResponse(
            order_id=loaded_existing.id,
            order=to_order_detail_response(loaded_existing),
            checkout_url=url,
            tx_ref=payment.tx_ref,
        )

    _check_email_verification_if_required(db, user)

    max_pending = int(settings_service.get_setting_value(db, "checkout.maxPendingOrders"))
    active_pending_count = int(
        db.execute(
            sa.select(sa.func.count(Order.id)).where(
                Order.customer_id == user.id,
                Order.status == OrderStatus.PENDING_PAYMENT,
            )
        ).scalar_one()
    )
    if active_pending_count >= max_pending:
        raise ConflictError(
            f"You already have {active_pending_count} unpaid pending orders. "
            "Complete or cancel one before starting another checkout.",
            code="MAX_PENDING_ORDERS_REACHED",
        )

    address = addresses_service.get_user_address(db, address_id=data.address_id, user_id=user.id)
    lines = _load_validated_cart_lines(db, user.id)
    zone = addresses_service.find_delivery_zone_for_city(db, address.city)
    delivery_mode = str(settings_service.get_setting_value(db, "delivery.mode"))
    reservation_minutes = int(settings_service.get_setting_value(db, "checkout.reservationMinutes"))

    # Reserve stock atomically in ascending product_id order (deadlock avoidance, BUSINESS_RULES §3)
    sorted_lines = sorted(lines, key=lambda pair: pair[0].id)
    for product, qty in sorted_lines:
        inventory_service.reserve_stock_atomic(
            db,
            product_id=product.id,
            quantity=qty,
            product_title=product.title,
        )

    commission_bps = products_service.get_commission_bps(db)
    subtotal_minor = add_minor(
        *(
            multiply_minor(compute_listing_price_minor(p.price_minor, commission_bps), qty)
            for p, qty in sorted_lines
        )
    )
    seller_ids = sorted({p.seller_id for p, _ in sorted_lines})
    delivery_fee_minor = multiply_minor(zone.fee_minor, len(seller_ids))
    total_minor = add_minor(subtotal_minor, delivery_fee_minor)

    now = now_utc()
    address_snapshot = {
        "label": address.label,
        "fullName": address.full_name,
        "phone": address.phone,
        "city": address.city,
        "subCity": address.sub_city,
        "line1": address.line1,
        "notes": address.notes,
        "zoneName": zone.name,
    }

    order = Order(
        order_number=_generate_order_number(db),
        customer_id=user.id,
        status=OrderStatus.PENDING_PAYMENT,
        payment_status=PaymentStatus.INITIATED,
        subtotal_minor=subtotal_minor,
        delivery_fee_minor=delivery_fee_minor,
        discount_minor=0,
        total_minor=total_minor,
        currency=CURRENCY,
        shipping_address=address_snapshot,
        customer_note=data.customer_note.strip() if data.customer_note else None,
        idempotency_key=cleaned_idem,
        idempotency_hash=payload_hash,
        reserved_until=now + timedelta(minutes=reservation_minutes),
        placed_at=now,
    )
    db.add(order)
    db.flush()

    shipment_by_seller: dict[str, Shipment] = {}
    for seller_id in seller_ids:
        shipment = Shipment(
            order_id=order.id,
            seller_id=seller_id,
            method=delivery_mode,
            fee_minor=zone.fee_minor,
            status=ShipmentStatus.PENDING,
        )
        db.add(shipment)
        db.flush()
        shipment_by_seller[seller_id] = shipment

    for product, qty in sorted_lines:
        unit_listing_price = compute_listing_price_minor(product.price_minor, commission_bps)
        db.add(
            OrderItem(
                order_id=order.id,
                shipment_id=shipment_by_seller[product.seller_id].id,
                product_id=product.id,
                seller_id=product.seller_id,
                title_snapshot=product.title,
                base_unit_price_minor=product.price_minor,
                unit_price_minor=unit_listing_price,
                quantity=qty,
                status=ItemStatus.PENDING,
                platform_fee_minor=0,
            )
        )

    db.add(
        OrderEvent(
            order_id=order.id,
            type=OrderEventType.ORDER_PLACED,
            from_status=None,
            to_status=OrderStatus.PENDING_PAYMENT.value,
            actor_id=user.id,
            actor_role="CUSTOMER",
            note="Order created; awaiting payment verification.",
        )
    )

    tx_ref = f"tx_{order.id.replace('-', '')}"
    payment = Payment(
        order_id=order.id,
        provider=payment_provider.name,
        tx_ref=tx_ref,
        amount_minor=total_minor,
        currency=CURRENCY,
        status=PaymentStatus.INITIATED,
    )
    db.add(payment)
    db.flush()

    admin_notifications_service.create_admin_notification(
        db,
        kind="ORDER_PLACED",
        severity="INFO",
        title=f"New order {order.order_number}",
        message=(
            f"{user.name} ({user.email}) placed order {order.order_number} for {etb(total_minor)}."
        ),
        href="/admin/orders",
        actor_user_id=user.id,
        actor_label=f"{user.name} ({user.email})",
        entity_type="Order",
        entity_id=order.id,
        details={"orderNumber": order.order_number, "totalMinor": total_minor},
    )

    checkout_res = payment_provider.create_checkout(
        CheckoutInput(
            order_id=order.id,
            tx_ref=tx_ref,
            amount_minor=total_minor,
            currency="ETB",
            customer_name=user.name,
            customer_email=user.email,
            customer_phone=user.phone,
            return_url=return_url,
            webhook_url=webhook_url,
        )
    )

    db.flush()
    loaded = _load_order_with_relations(db, order.id)
    assert loaded is not None
    return CheckoutCreatedResponse(
        order_id=loaded.id,
        order=to_order_detail_response(loaded),
        checkout_url=checkout_res.checkout_url,
        tx_ref=tx_ref,
    )


def list_customer_orders(db: Session, customer_id: str) -> list[OrderSummaryResponse]:
    stmt = (
        sa.select(Order)
        .options(selectinload(Order.items))
        .where(Order.customer_id == customer_id)
        .order_by(Order.created_at.desc(), Order.id.asc())
    )
    rows = list(db.execute(stmt).scalars().unique().all())
    return [to_order_summary_response(r) for r in rows]


def get_customer_order(db: Session, *, order_id: str, customer_id: str) -> OrderDetailResponse:
    order = _load_order_with_relations(db, order_id)
    if order is None:
        raise NotFoundError("Order not found.")
    assert_owns(order.customer_id, customer_id, "order")
    return to_order_detail_response(order)


def _attempt_provider_refund(
    provider: PaymentProvider, payment: Payment | None, amount_minor: int
) -> tuple[bool, str | None]:
    if payment is None or not payment.provider_ref or amount_minor <= 0:
        return False, None
    try:
        ok, raw_res = provider.refund(payment.provider_ref, amount_minor)
    except Exception:
        return False, None
    if not ok:
        return False, None
    ref_id = str(raw_res.get("providerRef") or "") or None if isinstance(raw_res, dict) else None
    return True, ref_id


def cancel_unpaid_customer_order(
    db: Session,
    *,
    order_id: str,
    customer_id: str,
) -> OrderDetailResponse:
    """Cancel an unpaid order OR a paid order whose shipments are all still `PENDING` (§13)."""
    locked_order_id = db.execute(
        sa.select(Order.id).where(Order.id == order_id).with_for_update()
    ).scalar_one_or_none()
    if locked_order_id is None:
        raise NotFoundError("Order not found.")
    order = _load_order_with_relations(db, locked_order_id)
    if order is None:
        raise NotFoundError("Order not found.")
    assert_owns(order.customer_id, customer_id, "order")

    now = now_utc()
    if order.status == OrderStatus.PENDING_PAYMENT:
        inventory_service.release_reserved_stock(db, order.items)
        order.status = OrderStatus.CANCELLED
        order.payment_status = PaymentStatus.FAILED
        order.cancelled_at = now
        order.cancel_reason = "Cancelled by customer before payment."
        for item in order.items:
            item.status = ItemStatus.CANCELLED
        for payment in order.payments:
            if payment.status in {PaymentStatus.INITIATED, PaymentStatus.PENDING}:
                payment.status = PaymentStatus.FAILED
        for shipment in order.shipments:
            shipment.status = ShipmentStatus.CANCELLED
            shipment.cancelled_at = now
        db.add(
            OrderEvent(
                order_id=order.id,
                type=OrderEventType.ORDER_CANCELLED,
                from_status=OrderStatus.PENDING_PAYMENT.value,
                to_status=OrderStatus.CANCELLED.value,
                actor_id=customer_id,
                actor_role="CUSTOMER",
                note="Cancelled by customer before payment.",
            )
        )
        db.flush()
        db.expire(order, ["items", "payments", "shipments", "events", "refunds"])
        reloaded = _load_order_with_relations(db, order.id)
        assert reloaded is not None
        return to_order_detail_response(reloaded)

    if order.status == OrderStatus.PAID and all(
        s.status == ShipmentStatus.PENDING for s in order.shipments
    ):
        inventory_service.release_reserved_stock(db, order.items)
        order.status = OrderStatus.CANCELLED
        order.cancelled_at = now
        order.cancel_reason = "Cancelled by customer before seller acceptance."

        paid_record: Payment | None = next(
            (p for p in order.payments if p.status == PaymentStatus.SUCCESS), None
        )
        provider = (
            get_payment_provider_by_name(paid_record.provider)
            if paid_record is not None
            else get_payment_provider()
        )

        for item in order.items:
            line_gross = multiply_minor(item.unit_price_minor, item.quantity)
            existing_pending_minor = sum(
                r.amount_minor
                for r in order.refunds
                if r.order_item_id == item.id
                and r.kind == RefundKind.ITEM
                and r.status == RefundStatus.PENDING_MANUAL
            )
            rem_minor = max(0, line_gross - item.refunded_minor - existing_pending_minor)
            item.status = ItemStatus.CANCELLED
            item.platform_fee_minor = 0
            if rem_minor > 0:
                provider_ok, provider_refund_ref = _attempt_provider_refund(
                    provider, paid_record, rem_minor
                )
                if provider_ok:
                    item.refunded_minor = min(line_gross, item.refunded_minor + rem_minor)
                    item.refunded_quantity = item.quantity
                db.add(
                    Refund(
                        order_id=order.id,
                        order_item_id=item.id,
                        payment_id=paid_record.id if paid_record is not None else None,
                        kind=RefundKind.ITEM,
                        reason_code=RefundReason.CANCELLED_BEFORE_DISPATCH,
                        amount_minor=rem_minor,
                        reason="Cancelled by customer while awaiting seller acceptance.",
                        customer_note="Cancelled before seller acceptance",
                        status=(
                            RefundStatus.PROCESSED if provider_ok else RefundStatus.PENDING_MANUAL
                        ),
                        provider_refund_ref=provider_refund_ref,
                        requested_by_id=customer_id,
                        decided_at=now,
                        processed_at=now if provider_ok else None,
                    )
                )

        existing_delivery_refunds = sum(
            r.amount_minor
            for r in order.refunds
            if r.kind == RefundKind.DELIVERY_FEE and r.status != RefundStatus.REJECTED
        )
        remaining_delivery_fee = max(0, order.delivery_fee_minor - existing_delivery_refunds)
        for shipment in order.shipments:
            shipment.status = ShipmentStatus.CANCELLED
            shipment.cancelled_at = now
            fee_to_refund = min(shipment.fee_minor, remaining_delivery_fee)
            if fee_to_refund > 0:
                remaining_delivery_fee -= fee_to_refund
                provider_ok, provider_refund_ref = _attempt_provider_refund(
                    provider, paid_record, fee_to_refund
                )
                db.add(
                    Refund(
                        order_id=order.id,
                        order_item_id=None,
                        payment_id=paid_record.id if paid_record is not None else None,
                        kind=RefundKind.DELIVERY_FEE,
                        reason_code=RefundReason.CANCELLED_BEFORE_DISPATCH,
                        amount_minor=fee_to_refund,
                        reason=f"Delivery fee refund for cancelled shipment ({shipment.id[:8]}).",
                        status=(
                            RefundStatus.PROCESSED if provider_ok else RefundStatus.PENDING_MANUAL
                        ),
                        provider_refund_ref=provider_refund_ref,
                        requested_by_id=customer_id,
                        decided_at=now,
                        processed_at=now if provider_ok else None,
                    )
                )

        db.add(
            OrderEvent(
                order_id=order.id,
                type=OrderEventType.ORDER_CANCELLED,
                from_status=OrderStatus.PAID.value,
                to_status=OrderStatus.CANCELLED.value,
                actor_id=customer_id,
                actor_role="CUSTOMER",
                note="Cancelled by customer while awaiting seller acceptance; full refund created.",
            )
        )
        enqueue_email(
            db,
            to_email=order.customer.email,
            subject=f"Order {order.order_number} cancelled and refund initiated",
            template="order.cancelled_refunded",
            body_text=(
                f"Hello {order.customer.name},\n\n"
                f"Your order {order.order_number} was cancelled before seller acceptance "
                "and a full refund has been initiated.\n"
            ),
            payload={"orderId": order.id, "orderNumber": order.order_number},
        )
        notified_seller_emails: set[str] = set()
        for item in order.items:
            seller_email = item.seller.user.email
            if seller_email and seller_email not in notified_seller_emails:
                notified_seller_emails.add(seller_email)
                enqueue_email(
                    db,
                    to_email=seller_email,
                    subject=f"Order {order.order_number} cancelled before acceptance",
                    template="seller.order_cancelled",
                    body_text=(
                        f"Hello {item.seller.shop_name},\n\n"
                        f"Customer cancelled order {order.order_number} before acceptance.\n"
                    ),
                    payload={"orderId": order.id, "sellerId": item.seller_id},
                )
        db.flush()
        db.expire(order, ["items", "payments", "shipments", "events", "refunds"])
        reloaded = _load_order_with_relations(db, order.id)
        assert reloaded is not None
        return to_order_detail_response(reloaded)

    raise ConflictError(
        "Order can only be cancelled before the seller accepts the shipment.",
        code="INVALID_STATE_TRANSITION",
    )

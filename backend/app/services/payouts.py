"""Manual seller Payouts with `PayoutItem` single-settlement ledger & Admin Reports/Anomalies."""

from collections import defaultdict
from datetime import datetime, timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.dates import coerce_utc, now_utc
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.core.geo import normalize_city_key
from app.core.money import ensure_positive_minor, multiply_minor
from app.models.catalogue import Category, Product
from app.models.commerce import Order, OrderItem, Refund, Shipment
from app.models.enums import (
    ItemStatus,
    OrderStatus,
    PaymentStatus,
    PayoutItemKind,
    PayoutStatus,
    ProductStatus,
    RefundKind,
    RefundStatus,
    SellerStatus,
    ShipmentStatus,
)
from app.models.seller import Payout, PayoutItem, SellerProfile
from app.schemas.fulfilment import (
    AdminAnomalyItem,
    AdminAnomalyReportResponse,
    AdminPayoutCreateRequest,
    AdminPayoutUpdateRequest,
    AdminReportsResponse,
    CategorySalesReportItem,
    PayoutItemResponse,
    PayoutResponse,
)
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email


def to_payout_response(payout: Payout) -> PayoutResponse:
    ordered_items = sorted(payout.items, key=lambda x: (coerce_utc(x.created_at), x.id))
    return PayoutResponse(
        id=payout.id,
        seller_id=payout.seller_id,
        seller_shop_name=payout.seller.shop_name,
        amount_minor=payout.amount_minor,
        method=payout.method,
        reference=payout.reference,
        status=payout.status,
        period_start=payout.period_start,
        period_end=payout.period_end,
        created_by_id=payout.created_by_id,
        paid_at=payout.paid_at,
        created_at=payout.created_at,
        items=[
            PayoutItemResponse(
                id=pi.id,
                order_item_id=pi.order_item_id,
                shipment_id=pi.shipment_id,
                kind=pi.kind,
                amount_minor=pi.amount_minor,
                note=pi.note,
                created_at=pi.created_at,
            )
            for pi in ordered_items
        ],
    )


def list_seller_payouts(db: Session, seller_id: str) -> list[PayoutResponse]:
    stmt = (
        sa.select(Payout)
        .options(joinedload(Payout.seller), selectinload(Payout.items))
        .where(Payout.seller_id == seller_id)
        .order_by(Payout.created_at.desc(), Payout.id.asc())
    )
    rows = list(db.execute(stmt).scalars().unique().all())
    return [to_payout_response(r) for r in rows]


def list_admin_payouts(
    db: Session,
    *,
    seller_id: str | None = None,
    status: PayoutStatus | None = None,
) -> list[PayoutResponse]:
    stmt = (
        sa.select(Payout)
        .options(joinedload(Payout.seller), selectinload(Payout.items))
        .order_by(Payout.created_at.desc(), Payout.id.asc())
    )
    if seller_id is not None:
        stmt = stmt.where(Payout.seller_id == seller_id)
    if status is not None:
        stmt = stmt.where(Payout.status == status)
    rows = list(db.execute(stmt).scalars().unique().all())
    return [to_payout_response(r) for r in rows]


_PARTIAL_ADVANCE_NOTE_PREFIX = "Partial balance advance"
_PARTIAL_OFFSET_NOTE_PREFIX = "Applied prior partial payout balance"


def _item_net_payable_minor(item: OrderItem) -> int:
    gross = multiply_minor(item.unit_price_minor, item.quantity)
    return max(0, (gross - item.refunded_minor) - item.platform_fee_minor)


def create_admin_payout(
    db: Session,
    *,
    data: AdminPayoutCreateRequest,
    actor_id: str,
) -> PayoutResponse:
    # Lock SellerProfile row first (single-table FOR UPDATE, zero joins) so concurrent payout
    # creation/updates for the same seller serialize cleanly on PostgreSQL.
    locked_seller_id = db.execute(
        sa.select(SellerProfile.id).where(SellerProfile.id == data.seller_id).with_for_update()
    ).scalar_one_or_none()
    if locked_seller_id is None:
        raise NotFoundError("Seller profile not found.")
    seller = db.execute(
        sa.select(SellerProfile)
        .options(joinedload(SellerProfile.user))
        .where(SellerProfile.id == locked_seller_id)
    ).scalar_one()

    if data.order_item_ids is not None and len(data.order_item_ids) != len(
        set(data.order_item_ids)
    ):
        raise ValidationAppError("Duplicate order item IDs are not allowed in a payout.")

    now = now_utc()
    hold_days = int(settings_service.get_setting_value(db, "payouts.holdDays"))
    eligible_cutoff = now - timedelta(days=hold_days)

    # Already-settled SALE lines across all payouts
    settled_sale_rows = list(
        db.execute(
            sa.select(PayoutItem)
            .join(Payout, PayoutItem.payout_id == Payout.id)
            .where(
                Payout.seller_id == seller.id,
                PayoutItem.kind == PayoutItemKind.SALE,
                PayoutItem.order_item_id.is_not(None),
            )
        )
        .scalars()
        .all()
    )
    settled_sale_by_item: dict[str, int] = {
        str(r.order_item_id): r.amount_minor for r in settled_sale_rows if r.order_item_id
    }

    # Already-settled SELLER delivery fee lines across all payouts
    settled_delivery_rows = list(
        db.execute(
            sa.select(PayoutItem)
            .join(Payout, PayoutItem.payout_id == Payout.id)
            .where(
                Payout.seller_id == seller.id,
                PayoutItem.kind == PayoutItemKind.DELIVERY_FEE,
                PayoutItem.shipment_id.is_not(None),
            )
        )
        .scalars()
        .all()
    )
    settled_delivery_by_shipment: dict[str, int] = {
        str(r.shipment_id): r.amount_minor for r in settled_delivery_rows if r.shipment_id
    }

    if data.order_item_ids:
        for req_item_id in data.order_item_ids:
            if req_item_id in settled_sale_by_item:
                raise ConflictError(
                    f"Order item '{req_item_id}' has already been settled in a previous payout.",
                    code="ALREADY_EXISTS",
                )

    # Load delivered paid items for this seller
    delivered_stmt = (
        sa.select(OrderItem)
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            OrderItem.seller_id == seller.id,
            Order.payment_status == PaymentStatus.SUCCESS,
            OrderItem.delivered_at.is_not(None),
            OrderItem.delivered_at <= eligible_cutoff,
        )
        .order_by(OrderItem.delivered_at.asc(), OrderItem.id.asc())
    )
    delivered_items = list(db.execute(delivered_stmt).scalars().all())
    by_id = {i.id: i for i in delivered_items}

    # Load delivered SELLER-mode shipments for this seller
    delivered_shipments_stmt = (
        sa.select(Shipment)
        .options(joinedload(Shipment.order))
        .join(Order, Shipment.order_id == Order.id)
        .where(
            Shipment.seller_id == seller.id,
            Shipment.method == "SELLER",
            Shipment.status == ShipmentStatus.DELIVERED,
            Shipment.fee_minor > 0,
            Order.payment_status == PaymentStatus.SUCCESS,
            Shipment.delivered_at.is_not(None),
            Shipment.delivered_at <= eligible_cutoff,
        )
        .order_by(Shipment.delivered_at.asc(), Shipment.id.asc())
    )
    delivered_shipments = list(db.execute(delivered_shipments_stmt).scalars().all())
    shipment_order_ids = list(
        {s.order_id for s in delivered_shipments}
        | {
            sh.order_id
            for sid in settled_delivery_by_shipment
            if (sh := db.get(Shipment, sid)) is not None
        }
    )
    refunded_delivery_by_order: dict[str, int] = {}
    if shipment_order_ids:
        deliv_refund_rows = db.execute(
            sa.select(Refund.order_id, sa.func.coalesce(sa.func.sum(Refund.amount_minor), 0))
            .where(
                Refund.order_id.in_(shipment_order_ids),
                Refund.kind == RefundKind.DELIVERY_FEE,
                Refund.status == RefundStatus.PROCESSED,
            )
            .group_by(Refund.order_id)
        ).all()
        refunded_delivery_by_order = {str(oid): int(amt) for oid, amt in deliv_refund_rows}

    ledger_entries: list[tuple[str | None, str | None, PayoutItemKind, int, str]] = []

    # 1. Post-payout refund adjustments: if a previously settled item or delivery fee later had a
    # refund reducing its net below what was settled (minus prior adjustments), carry a negative
    # adjustment line.
    existing_adj_rows = list(
        db.execute(
            sa.select(PayoutItem)
            .join(Payout, PayoutItem.payout_id == Payout.id)
            .where(
                Payout.seller_id == seller.id,
                Payout.status != PayoutStatus.CANCELLED,
                PayoutItem.kind == PayoutItemKind.ADJUSTMENT,
                sa.or_(
                    PayoutItem.order_item_id.is_not(None),
                    PayoutItem.shipment_id.is_not(None),
                ),
            )
        )
        .scalars()
        .all()
    )
    prior_adj_by_item: dict[str, int] = defaultdict(int)
    prior_adj_by_shipment: dict[str, int] = defaultdict(int)
    for adj in existing_adj_rows:
        if adj.order_item_id:
            prior_adj_by_item[adj.order_item_id] += adj.amount_minor
        if adj.shipment_id:
            prior_adj_by_shipment[adj.shipment_id] += adj.amount_minor

    for settled_id, settled_amount in settled_sale_by_item.items():
        settled_item = by_id.get(settled_id) or db.get(OrderItem, settled_id)
        if settled_item is None:
            continue
        current_net = _item_net_payable_minor(settled_item)
        already_accounted = settled_amount + prior_adj_by_item.get(settled_id, 0)
        delta = current_net - already_accounted
        if delta < 0:
            ledger_entries.append(
                (
                    settled_id,
                    None,
                    PayoutItemKind.ADJUSTMENT,
                    delta,
                    f"Post-payout refund adjustment on {settled_item.title_snapshot}",
                )
            )

    for settled_ship_id, settled_fee in settled_delivery_by_shipment.items():
        settled_ship = db.get(Shipment, settled_ship_id)
        if settled_ship is None:
            continue
        current_fee_net = max(
            0, settled_ship.fee_minor - refunded_delivery_by_order.get(settled_ship.order_id, 0)
        )
        already_accounted = settled_fee + prior_adj_by_shipment.get(settled_ship_id, 0)
        delta = current_fee_net - already_accounted
        if delta < 0:
            ledger_entries.append(
                (
                    None,
                    settled_ship_id,
                    PayoutItemKind.ADJUSTMENT,
                    delta,
                    "Post-payout delivery fee refund adjustment",
                )
            )

    # Prior partial advance adjustments not tied to specific order items
    unlinked_advance_rows = list(
        db.execute(
            sa.select(PayoutItem)
            .join(Payout, PayoutItem.payout_id == Payout.id)
            .where(
                Payout.seller_id == seller.id,
                Payout.status != PayoutStatus.CANCELLED,
                PayoutItem.kind == PayoutItemKind.ADJUSTMENT,
                PayoutItem.order_item_id.is_(None),
                PayoutItem.shipment_id.is_(None),
            )
        )
        .scalars()
        .all()
    )
    prior_unlinked_advance = sum(
        row.amount_minor
        for row in unlinked_advance_rows
        if row.note
        and (
            row.note.startswith(_PARTIAL_ADVANCE_NOTE_PREFIX)
            or row.note.startswith(_PARTIAL_OFFSET_NOTE_PREFIX)
        )
    )

    # 2. Unsettled SALE & SELLER DELIVERY_FEE lines
    if data.order_item_ids is not None:
        selected_order_ids: set[str] = set()
        for req_id in data.order_item_ids:
            target = by_id.get(req_id)
            if target is None:
                raise ValidationAppError(
                    f"Order item '{req_id}' is not eligible for payout settlement."
                )
            selected_order_ids.add(target.order_id)
            payable = _item_net_payable_minor(target)
            if payable > 0:
                ledger_entries.append(
                    (
                        target.id,
                        None,
                        PayoutItemKind.SALE,
                        payable,
                        f"Settlement for {target.title_snapshot}",
                    )
                )
        for shipment in delivered_shipments:
            if shipment.id in settled_delivery_by_shipment:
                continue
            if shipment.order_id not in selected_order_ids:
                continue
            fee_payable = max(
                0, shipment.fee_minor - refunded_delivery_by_order.get(shipment.order_id, 0)
            )
            if fee_payable > 0:
                ledger_entries.append(
                    (
                        None,
                        shipment.id,
                        PayoutItemKind.DELIVERY_FEE,
                        fee_payable,
                        f"Delivery fee for order {shipment.order.order_number}",
                    )
                )
        computed_ledger_total = sum(amt for _, _, _, amt, _ in ledger_entries)
        if data.amount_minor is not None:
            final_amount = ensure_positive_minor(data.amount_minor, "amount_minor")
            if computed_ledger_total != final_amount:
                diff = final_amount - computed_ledger_total
                ledger_entries.append(
                    (
                        None,
                        None,
                        PayoutItemKind.ADJUSTMENT,
                        diff,
                        "Manual settlement balance adjustment",
                    )
                )
        else:
            if computed_ledger_total <= 0:
                raise ConflictError(
                    "No positive payable balance is currently eligible for settlement.",
                    code="NO_PAYABLE_ITEMS",
                )
            final_amount = computed_ledger_total
    else:
        if prior_unlinked_advance != 0:
            ledger_entries.append(
                (
                    None,
                    None,
                    PayoutItemKind.ADJUSTMENT,
                    -prior_unlinked_advance,
                    _PARTIAL_OFFSET_NOTE_PREFIX,
                )
            )
        candidate_lines: list[tuple[str | None, str | None, PayoutItemKind, int, str]] = []
        for item in delivered_items:
            if item.id in settled_sale_by_item:
                continue
            payable = _item_net_payable_minor(item)
            if payable <= 0:
                continue
            candidate_lines.append(
                (
                    item.id,
                    None,
                    PayoutItemKind.SALE,
                    payable,
                    f"Settlement for {item.title_snapshot}",
                )
            )
        for shipment in delivered_shipments:
            if shipment.id in settled_delivery_by_shipment:
                continue
            fee_payable = max(
                0, shipment.fee_minor - refunded_delivery_by_order.get(shipment.order_id, 0)
            )
            if fee_payable <= 0:
                continue
            candidate_lines.append(
                (
                    None,
                    shipment.id,
                    PayoutItemKind.DELIVERY_FEE,
                    fee_payable,
                    f"Delivery fee for order {shipment.order.order_number}",
                )
            )

        base_sum = sum(amt for _, _, _, amt, _ in ledger_entries)
        full_auto_total = base_sum + sum(payable for _, _, _, payable, _ in candidate_lines)

        if data.amount_minor is not None:
            final_amount = ensure_positive_minor(data.amount_minor, "amount_minor")
            if final_amount < full_auto_total:
                # Settle only whole delivered lines that fit within `final_amount`; record any
                # remainder as a trackable partial advance so remaining lines stay eligible later.
                running = base_sum
                for item_id, ship_id, kind, payable, note in candidate_lines:
                    if running + payable <= final_amount:
                        ledger_entries.append((item_id, ship_id, kind, payable, note))
                        running += payable
                remainder = final_amount - running
                if remainder != 0:
                    ledger_entries.append(
                        (
                            None,
                            None,
                            PayoutItemKind.ADJUSTMENT,
                            remainder,
                            _PARTIAL_ADVANCE_NOTE_PREFIX,
                        )
                    )
            else:
                for item_id, ship_id, kind, payable, note in candidate_lines:
                    ledger_entries.append((item_id, ship_id, kind, payable, note))
                if full_auto_total != final_amount:
                    ledger_entries.append(
                        (
                            None,
                            None,
                            PayoutItemKind.ADJUSTMENT,
                            final_amount - full_auto_total,
                            "Manual settlement balance adjustment",
                        )
                    )
        else:
            for item_id, ship_id, kind, payable, note in candidate_lines:
                ledger_entries.append((item_id, ship_id, kind, payable, note))
            if full_auto_total <= 0:
                raise ConflictError(
                    "No positive payable balance is currently eligible for settlement.",
                    code="NO_PAYABLE_ITEMS",
                )
            final_amount = full_auto_total

    status = PayoutStatus.PAID if data.mark_paid else PayoutStatus.PENDING
    payout = Payout(
        seller_id=seller.id,
        amount_minor=final_amount,
        method=data.method.strip(),
        reference=data.reference.strip() if data.reference else None,
        status=status,
        period_start=data.period_start,
        period_end=data.period_end,
        created_by_id=actor_id,
        paid_at=now if data.mark_paid else None,
    )
    db.add(payout)
    db.flush()

    for oi_id, ship_id, kind, amt, note in ledger_entries:
        db.add(
            PayoutItem(
                payout_id=payout.id,
                order_item_id=oi_id,
                shipment_id=ship_id,
                kind=kind,
                amount_minor=amt,
                note=note,
            )
        )
    db.flush()

    record_audit(
        db,
        actor_id=actor_id,
        action="payout.create",
        entity_type="Payout",
        entity_id=payout.id,
        details={
            "sellerId": seller.id,
            "shopName": seller.shop_name,
            "amountMinor": payout.amount_minor,
            "method": payout.method,
            "reference": payout.reference,
            "status": str(payout.status),
            "itemCount": len(ledger_entries),
        },
    )
    if status == PayoutStatus.PAID:
        enqueue_email(
            db,
            to_email=seller.user.email,
            subject=f"Enku Made payout marked paid ({payout.reference or payout.id[:8]})",
            template="payout.paid",
            body_text=(f"Hello {seller.shop_name},\n\nA settlement payout has been marked PAID.\n"),
            payload={"payoutId": payout.id, "amountMinor": payout.amount_minor},
        )
    db.flush()

    reloaded = db.execute(
        sa.select(Payout)
        .options(joinedload(Payout.seller), selectinload(Payout.items))
        .where(Payout.id == payout.id)
    ).scalar_one()
    return to_payout_response(reloaded)


def update_admin_payout(
    db: Session,
    *,
    payout_id: str,
    data: AdminPayoutUpdateRequest,
    actor_id: str,
) -> PayoutResponse:
    seller_id = db.execute(
        sa.select(Payout.seller_id).where(Payout.id == payout_id)
    ).scalar_one_or_none()
    if seller_id is None:
        raise NotFoundError("Payout record not found.")

    # Consistent lock order: SellerProfile -> Payout (single-table FOR UPDATE, zero joins)
    db.execute(
        sa.select(SellerProfile.id).where(SellerProfile.id == seller_id).with_for_update()
    ).scalar_one()
    db.execute(sa.select(Payout.id).where(Payout.id == payout_id).with_for_update()).scalar_one()

    stmt = (
        sa.select(Payout)
        .options(
            joinedload(Payout.seller).joinedload(SellerProfile.user),
            selectinload(Payout.items),
        )
        .where(Payout.id == payout_id)
    )
    payout = db.execute(stmt).scalar_one_or_none()
    if payout is None:
        raise NotFoundError("Payout record not found.")
    if payout.status != PayoutStatus.PENDING:
        raise ConflictError(f"Cannot modify payout already in '{payout.status}' status.")

    new_status = PayoutStatus(data.status)
    payout.status = new_status
    if data.method is not None and data.method.strip():
        payout.method = data.method.strip()
    if data.reference is not None:
        payout.reference = data.reference.strip() or None
    if new_status == PayoutStatus.PAID:
        payout.paid_at = now_utc()
        enqueue_email(
            db,
            to_email=payout.seller.user.email,
            subject=f"Enku Made payout marked paid ({payout.reference or payout.id[:8]})",
            template="payout.paid",
            body_text=f"Hello {payout.seller.shop_name},\n\nYour payout has been marked PAID.\n",
            payload={"payoutId": payout.id, "amountMinor": payout.amount_minor},
        )
    elif new_status == PayoutStatus.CANCELLED:
        # Release SALE item locks if a draft payout is cancelled before transfer
        for pi in list(payout.items):
            db.delete(pi)

    record_audit(
        db,
        actor_id=actor_id,
        action="payout.update_status",
        entity_type="Payout",
        entity_id=payout.id,
        details={
            "sellerId": payout.seller_id,
            "amountMinor": payout.amount_minor,
            "status": str(new_status),
            "reference": payout.reference,
        },
    )
    db.flush()
    return to_payout_response(payout)


def get_marketplace_reports(db: Session) -> AdminReportsResponse:
    paid_orders = list(
        db.execute(sa.select(Order).where(Order.payment_status == PaymentStatus.SUCCESS))
        .scalars()
        .all()
    )
    gross_paid_merchandise = sum(o.subtotal_minor for o in paid_orders)
    delivery_fees_collected = sum(o.delivery_fee_minor for o in paid_orders)

    processed_refunds = int(
        db.execute(
            sa.select(sa.func.coalesce(sa.func.sum(Refund.amount_minor), 0)).where(
                Refund.status == RefundStatus.PROCESSED
            )
        ).scalar_one()
    )

    delivered_items = list(
        db.execute(
            sa.select(OrderItem)
            .options(joinedload(OrderItem.product).joinedload(Product.category))
            .join(Order, OrderItem.order_id == Order.id)
            .where(
                Order.payment_status == PaymentStatus.SUCCESS,
                OrderItem.delivered_at.is_not(None),
            )
        )
        .scalars()
        .all()
    )

    net_delivered = sum(
        max(0, multiply_minor(i.unit_price_minor, i.quantity) - i.refunded_minor)
        for i in delivered_items
    )
    platform_fees = sum(i.platform_fee_minor for i in delivered_items)

    payouts_paid = int(
        db.execute(
            sa.select(sa.func.coalesce(sa.func.sum(Payout.amount_minor), 0)).where(
                Payout.status == PayoutStatus.PAID
            )
        ).scalar_one()
    )

    status_rows = db.execute(
        sa.select(Order.status, sa.func.count(Order.id)).group_by(Order.status)
    ).all()
    orders_by_status = {str(s): 0 for s in OrderStatus}
    for st, cnt in status_rows:
        orders_by_status[str(st)] = int(cnt)

    approved_sellers = int(
        db.execute(
            sa.select(sa.func.count(SellerProfile.id)).where(
                SellerProfile.status == SellerStatus.APPROVED
            )
        ).scalar_one()
    )
    published_products = int(
        db.execute(
            sa.select(sa.func.count(Product.id)).where(
                Product.status == ProductStatus.PUBLISHED,
                Product.deleted_at.is_(None),
            )
        ).scalar_one()
    )

    cat_map: dict[str, CategorySalesReportItem] = {}
    for item in delivered_items:
        net_line = max(
            0, multiply_minor(item.unit_price_minor, item.quantity) - item.refunded_minor
        )
        if net_line == 0 or item.status != ItemStatus.DELIVERED:
            continue
        cat: Category = item.product.category
        existing = cat_map.get(cat.id)
        net_units = max(0, item.quantity - item.refunded_quantity)
        if existing is None:
            cat_map[cat.id] = CategorySalesReportItem(
                category_id=cat.id,
                category_name=cat.name,
                delivered_units=net_units,
                net_sales_minor=net_line,
            )
        else:
            existing.delivered_units += net_units
            existing.net_sales_minor += net_line

    top_categories = sorted(
        cat_map.values(),
        key=lambda c: (-c.net_sales_minor, c.category_name),
    )

    return AdminReportsResponse(
        gross_paid_merchandise_minor=gross_paid_merchandise,
        delivery_fees_collected_minor=delivery_fees_collected,
        processed_refunds_minor=processed_refunds,
        net_delivered_merchandise_minor=net_delivered,
        platform_fees_earned_minor=platform_fees,
        payouts_paid_minor=payouts_paid,
        orders_by_status=orders_by_status,
        approved_sellers_count=approved_sellers,
        published_products_count=published_products,
        top_categories=top_categories,
    )


def get_anomaly_reports(db: Session) -> AdminAnomalyReportResponse:
    """Advisory ranking-integrity anomaly flags (`BUSINESS_RULES.md` §14)."""
    stmt = (
        sa.select(OrderItem)
        .options(
            joinedload(OrderItem.order).joinedload(Order.customer),
            joinedload(OrderItem.seller).joinedload(SellerProfile.user),
        )
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            Order.payment_status == PaymentStatus.SUCCESS,
            OrderItem.status == ItemStatus.DELIVERED,
            OrderItem.rank_excluded_at.is_(None),
        )
    )
    items = list(db.execute(stmt).scalars().all())

    seller_totals: dict[str, int] = defaultdict(int)
    seller_buyer_totals: dict[tuple[str, str], int] = defaultdict(int)
    seller_names: dict[str, str] = {}
    buyer_order_times: dict[tuple[str, str], list[tuple[str, datetime]]] = defaultdict(list)
    seller_item_events: dict[str, list[tuple[datetime, int]]] = defaultdict(list)
    anomalies: list[AdminAnomalyItem] = []
    seen_shared_phone: set[tuple[str, str]] = set()
    seen_shared_address: set[tuple[str, str]] = set()
    now = now_utc()
    recent_cutoff = now - timedelta(days=7)

    for item in items:
        net = max(0, multiply_minor(item.unit_price_minor, item.quantity) - item.refunded_minor)
        if net <= 0:
            continue
        sid = item.seller_id
        cid = item.order.customer_id
        seller_names[sid] = item.seller.shop_name
        seller_totals[sid] += net
        seller_buyer_totals[(sid, cid)] += net
        placed_utc = coerce_utc(item.order.placed_at)
        buyer_order_times[(sid, cid)].append((item.order_id, placed_utc))
        deb_ts = coerce_utc(item.delivered_at) if item.delivered_at else placed_utc
        seller_item_events[sid].append((deb_ts, net))

        seller_phone = item.seller.user.phone
        buyer_phone = item.order.customer.phone or str(item.order.shipping_address.get("phone", ""))
        if (
            seller_phone
            and buyer_phone
            and seller_phone == buyer_phone
            and (sid, cid) not in seen_shared_phone
        ):
            seen_shared_phone.add((sid, cid))
            anomalies.append(
                AdminAnomalyItem(
                    kind="SHARED_PHONE",
                    seller_id=sid,
                    shop_name=item.seller.shop_name,
                    detail=f"Buyer ({cid[:8]}) shares phone number with seller.",
                )
            )

        ship_addr = item.order.shipping_address or {}
        buyer_city = normalize_city_key(str(ship_addr.get("city", "")))
        seller_city = normalize_city_key(item.seller.city)
        buyer_line1 = str(ship_addr.get("line1", "")).strip().lower()
        seller_shop_norm = item.seller.shop_name.strip().lower()
        if (
            buyer_city
            and buyer_city == seller_city
            and buyer_line1
            and len(buyer_line1) >= 5
            and (
                buyer_line1 == (item.seller.contact_preference or "").strip().lower()
                or seller_shop_norm in buyer_line1
            )
            and (sid, cid) not in seen_shared_address
        ):
            seen_shared_address.add((sid, cid))
            anomalies.append(
                AdminAnomalyItem(
                    kind="SHARED_ADDRESS",
                    seller_id=sid,
                    shop_name=item.seller.shop_name,
                    detail=f"Buyer ({cid[:8]}) delivery address matches seller studio details.",
                )
            )

    for (sid, cid), buyer_net in seller_buyer_totals.items():
        total_net = seller_totals[sid]
        if total_net > 0 and len(items) >= 2 and (buyer_net * 100) // total_net > 40:
            pct = round((buyer_net * 100.0) / total_net, 1)
            anomalies.append(
                AdminAnomalyItem(
                    kind="BUYER_CONCENTRATION",
                    seller_id=sid,
                    shop_name=seller_names[sid],
                    detail=f"Single buyer ({cid[:8]}) accounts for {pct}% of eligible sales.",
                )
            )

    for (sid, cid), order_entries in buyer_order_times.items():
        unique_orders = dict(order_entries)
        if len(unique_orders) >= 2:
            sorted_ts = sorted(unique_orders.values())
            if (sorted_ts[-1] - sorted_ts[0]) <= timedelta(days=7):
                anomalies.append(
                    AdminAnomalyItem(
                        kind="REPEAT_BUYER_7D",
                        seller_id=sid,
                        shop_name=seller_names[sid],
                        detail=(
                            f"Buyer ({cid[:8]}) placed {len(unique_orders)} "
                            "delivered orders within 7 days."
                        ),
                    )
                )

    for sid, evs in seller_item_events.items():
        if len(evs) < 3:
            continue
        recent_sales = sum(amt for ts, amt in evs if ts >= recent_cutoff)
        older_evs = [(ts, amt) for ts, amt in evs if ts < recent_cutoff]
        if recent_sales > 0 and older_evs:
            oldest_ts = min(ts for ts, _ in older_evs)
            prior_weeks = max(1.0, (recent_cutoff - oldest_ts).total_seconds() / (7 * 86400))
            prior_weekly_avg = sum(amt for _, amt in older_evs) / prior_weeks
            if prior_weekly_avg > 0 and recent_sales > 3 * prior_weekly_avg:
                anomalies.append(
                    AdminAnomalyItem(
                        kind="SUDDEN_SPIKE",
                        seller_id=sid,
                        shop_name=seller_names[sid],
                        detail="Last 7-day eligible sales exceed 3x historical weekly average.",
                    )
                )

    return AdminAnomalyReportResponse(generated_at=now, items=anomalies)

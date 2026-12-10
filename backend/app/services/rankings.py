"""Best-selling Artisans leaderboard, EAT period SalesSummary engine, and Seller Performance Score.

Implements BUSINESS_RULES.md §§8, 9, 10, 14:
- Eligible sale: `OrderItem.status == DELIVERED`, `Order.payment_status == SUCCESS`,
  `delivered_at IS NOT NULL`, `rank_excluded_at IS NULL`, `delivered_at <= ref - ranking.holdDays`,
  and `(unit_price_minor * quantity - refunded_minor) > 0`.
- Net sales: `Σ(max(0, unit_price_minor * quantity - refunded_minor - platform_fee_minor))`
  attributed to the EAT period containing `delivered_at`.
- Deterministic tie-breakers:
  `net_sales_minor DESC -> completed_orders DESC -> rating_avg DESC (NULLS LAST) -> seller_id ASC`.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.cache import invalidate_public_cache
from app.core.dates import (
    EAT_TZ_NAME,
    PeriodBounds,
    WeekStart,
    all_time_bounds,
    coerce_utc,
    month_bounds_eat,
    now_utc,
    to_eat,
    week_bounds_eat,
)
from app.core.exceptions import NotFoundError
from app.core.geo import normalize_city_key
from app.core.money import etb, multiply_minor
from app.models.catalogue import Category
from app.models.commerce import Order, OrderEvent, OrderItem
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    PaymentStatus,
    RankPeriod,
    RefundReason,
    ReviewStatus,
    SellerStatus,
    UserStatus,
)
from app.models.seller import SellerProfile
from app.models.trust import Review, SalesSummary, SellerBadge
from app.models.user import User
from app.schemas.catalogue import CategoryResponse
from app.schemas.trust import (
    LeaderboardEntryResponse,
    LeaderboardResponse,
    SellerBadgeResponse,
    SellerPerformanceResponse,
    SellerPeriodPerformanceItem,
)
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.badges import rebuild_all_badges
from app.services.fulfilment import register_sales_recompute_hook


@dataclass
class _SellerAccumulator:
    seller_id: str
    net_sales_minor: int = 0
    completed_order_ids: set[str] | None = None
    accepted_order_ids: set[str] | None = None
    fulfilled_order_ids: set[str] | None = None

    def __post_init__(self) -> None:
        if self.completed_order_ids is None:
            self.completed_order_ids = set()
        if self.accepted_order_ids is None:
            self.accepted_order_ids = set()
        if self.fulfilled_order_ids is None:
            self.fulfilled_order_ids = set()


def format_sales_band(net_sales_minor: int, thresholds: list[int]) -> str:
    sorted_t = sorted(thresholds)
    if not sorted_t:
        return etb(net_sales_minor)
    if net_sales_minor < sorted_t[0]:
        return f"Under {etb(sorted_t[0])}"
    for idx in range(len(sorted_t) - 1):
        low = sorted_t[idx]
        high = sorted_t[idx + 1]
        if low <= net_sales_minor < high:
            return f"{etb(low)} – {etb(high)}"
    return f"{etb(sorted_t[-1])}+"


def resolve_period_bounds(
    period: RankPeriod,
    reference_utc: datetime,
    week_starts_on: WeekStart,
) -> PeriodBounds:
    if period == RankPeriod.WEEK:
        return week_bounds_eat(reference_utc, week_starts_on=week_starts_on)
    if period == RankPeriod.MONTH:
        return month_bounds_eat(reference_utc)
    return all_time_bounds()


def _in_bounds(ts: datetime, bounds: PeriodBounds) -> bool:
    utc_ts = coerce_utc(ts)
    if utc_ts < bounds.start_utc:
        return False
    return not (bounds.next_start_utc is not None and utc_ts >= bounds.next_start_utc)


def _item_fulfilment_flags(item: OrderItem) -> tuple[bool, bool]:
    """Return `(was_accepted_by_seller, was_fulfilled)` for fulfilment-rate tracking.

    - Seller/SLA unaccepted cancellations count as accepted/not-fulfilled.
    - Customer pre-acceptance cancellations are excluded from numerator & denominator.
    - Fully refunded items (`ItemStatus.REFUNDED`) are excluded from fulfilled count.
    """
    if item.status in {
        ItemStatus.ACCEPTED,
        ItemStatus.PREPARING,
        ItemStatus.DISPATCHED,
        ItemStatus.DELIVERED,
        ItemStatus.REFUNDED,
    }:
        was_accepted = True
    elif item.status == ItemStatus.CANCELLED:
        if item.shipment is not None and item.shipment.accepted_at is not None:
            was_accepted = True
        else:
            is_customer_cancel = any(
                r.reason_code == RefundReason.CANCELLED_BEFORE_DISPATCH for r in item.refunds
            ) or (
                item.order is not None
                and item.order.cancel_reason == "Cancelled by customer before seller acceptance."
            )
            is_seller_or_sla_cancel = any(
                r.reason_code in {RefundReason.SLA_EXPIRED, RefundReason.SELLER_CANCELLED}
                for r in item.refunds
            )
            was_accepted = (not is_customer_cancel) and is_seller_or_sla_cancel
    else:
        was_accepted = False

    was_fulfilled = (
        item.delivered_at is not None
        and item.status == ItemStatus.DELIVERED
        and item.rank_excluded_at is None
    )
    return was_accepted, was_fulfilled


def _accumulate_item_for_bounds(
    acc: _SellerAccumulator,
    item: OrderItem,
    bounds: PeriodBounds,
    *,
    hold_days: int,
    hold_cutoff: datetime,
) -> None:
    assert acc.completed_order_ids is not None
    assert acc.accepted_order_ids is not None
    assert acc.fulfilled_order_ids is not None

    ref_ts = item.delivered_at if item.delivered_at is not None else item.created_at
    was_accepted, was_fulfilled = _item_fulfilment_flags(item)
    if _in_bounds(ref_ts, bounds) and was_accepted:
        acc.accepted_order_ids.add(item.order_id)
        if was_fulfilled:
            acc.fulfilled_order_ids.add(item.order_id)

    if item.status != ItemStatus.DELIVERED or item.delivered_at is None:
        return
    if item.rank_excluded_at is not None:
        return
    if hold_days > 0 and coerce_utc(item.delivered_at) > hold_cutoff:
        return
    if not _in_bounds(item.delivered_at, bounds):
        return

    net_line = max(
        0,
        (multiply_minor(item.unit_price_minor, item.quantity) - item.refunded_minor)
        - item.platform_fee_minor,
    )
    if net_line <= 0:
        return

    acc.net_sales_minor += net_line
    acc.completed_order_ids.add(item.order_id)


def _compute_score_and_breakdown(
    *,
    net_sales_minor: int,
    accepted_cnt: int,
    fulfilled_cnt: int,
    raw_avg: float | None,
    rating_count: int,
    rank: int | None,
    eligible_nets: list[int],
    min_reviews: int,
) -> tuple[float | None, float, dict[str, Any]]:
    public_avg = (
        round(raw_avg, 2) if (rating_count >= min_reviews and raw_avg is not None) else None
    )
    fulfil_comp = (fulfilled_cnt * 100.0 / accepted_cnt) if accepted_cnt > 0 else 100.0

    n_eligible = len(eligible_nets)
    if rank is not None and n_eligible > 0:
        if n_eligible == 1:
            sales_comp = 100.0
        else:
            lower_count = sum(1 for v in eligible_nets if v < net_sales_minor)
            sales_comp = (lower_count * 100.0) / (n_eligible - 1)
    else:
        sales_comp = 0.0

    feedback_comp: float | None
    if rating_count >= min_reviews and raw_avg is not None:
        feedback_val = ((raw_avg - 1.0) / 4.0) * 100.0
        feedback_comp = feedback_val
        composite = 0.70 * sales_comp + 0.20 * fulfil_comp + 0.10 * feedback_val
        provisional = False
    else:
        feedback_comp = None
        composite = (0.70 / 0.90) * sales_comp + (0.20 / 0.90) * fulfil_comp
        provisional = True

    computed_score = round(composite, 2)
    breakdown: dict[str, Any] = {
        "salesPercentile": round(sales_comp, 2),
        "fulfilmentRate": round(fulfil_comp, 2),
        "buyerFeedback": round(feedback_comp, 2) if feedback_comp is not None else None,
        "provisional": provisional,
        "computedScore": computed_score,
    }
    return public_avg, computed_score, breakdown


def rebuild_period_summaries(
    db: Session,
    *,
    period: RankPeriod,
    reference_utc: datetime | None = None,
) -> int:
    ref = reference_utc if reference_utc is not None else now_utc()
    week_start_raw = str(settings_service.get_setting_value(db, "leaderboard.weekStartsOn"))
    week_starts_on: WeekStart = "SUN" if week_start_raw == "SUN" else "MON"
    min_reviews = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    min_orders_to_rank = int(settings_service.get_setting_value(db, "leaderboard.minOrdersToRank"))
    score_enabled = bool(settings_service.get_setting_value(db, "ranking.scoreEnabled"))
    hold_days = int(settings_service.get_setting_value(db, "ranking.holdDays"))
    hold_cutoff = now_utc() - timedelta(days=hold_days)

    bounds = resolve_period_bounds(period, ref, week_starts_on)

    approved_sellers = list(
        db.execute(
            sa.select(SellerProfile)
            .join(User, SellerProfile.user_id == User.id)
            .where(
                SellerProfile.status == SellerStatus.APPROVED,
                User.status == UserStatus.ACTIVE,
            )
        )
        .scalars()
        .all()
    )
    approved_ids = [s.id for s in approved_sellers]

    categories = list(
        db.execute(sa.select(Category).where(Category.is_active.is_(True))).scalars().all()
    )
    scopes = ["all", *[c.id for c in categories]]

    existing_for_period = list(
        db.execute(sa.select(SalesSummary).where(SalesSummary.period == period)).scalars().all()
    )
    for old_row in existing_for_period:
        if coerce_utc(old_row.period_start) == bounds.start_utc:
            db.delete(old_row)
    db.flush()

    if not approved_ids:
        return 0

    rating_rows = db.execute(
        sa.select(
            Review.seller_id,
            sa.func.avg(Review.product_stars),
            sa.func.count(Review.id),
        )
        .where(
            Review.seller_id.in_(approved_ids),
            Review.status == ReviewStatus.VISIBLE,
        )
        .group_by(Review.seller_id)
    ).all()
    ratings_by_seller: dict[str, tuple[float | None, int]] = {}
    for sid, avg_val, cnt_val in rating_rows:
        cnt = int(cnt_val)
        raw_avg = round(float(avg_val), 4) if avg_val is not None else None
        ratings_by_seller[str(sid)] = (raw_avg, cnt)

    paid_items = list(
        db.execute(
            sa.select(OrderItem)
            .options(
                joinedload(OrderItem.product),
                joinedload(OrderItem.shipment),
                joinedload(OrderItem.order),
                selectinload(OrderItem.refunds),
            )
            .join(Order, OrderItem.order_id == Order.id)
            .where(
                OrderItem.seller_id.in_(approved_ids),
                Order.payment_status == PaymentStatus.SUCCESS,
            )
        )
        .scalars()
        .unique()
        .all()
    )

    computed_now = now_utc()
    written_count = 0

    for scope in scopes:
        acc_by_seller: dict[str, _SellerAccumulator] = {
            sid: _SellerAccumulator(seller_id=sid) for sid in approved_ids
        }

        for item in paid_items:
            if scope != "all" and item.product.category_id != scope:
                continue
            _accumulate_item_for_bounds(
                acc_by_seller[item.seller_id],
                item,
                bounds,
                hold_days=hold_days,
                hold_cutoff=hold_cutoff,
            )

        eligible_accs: list[_SellerAccumulator] = []
        for sid in approved_ids:
            acc = acc_by_seller[sid]
            assert acc.completed_order_ids is not None
            if (
                scope != "all"
                and acc.net_sales_minor == 0
                and len(acc.accepted_order_ids or ()) == 0
            ):
                continue
            if len(acc.completed_order_ids) >= min_orders_to_rank and acc.net_sales_minor > 0:
                eligible_accs.append(acc)

        def _sort_key(a: _SellerAccumulator) -> tuple[int, int, float, str]:
            assert a.completed_order_ids is not None
            raw_avg, r_count = ratings_by_seller.get(a.seller_id, (None, 0))
            qualified_rating = raw_avg if (r_count >= min_reviews and raw_avg is not None) else -1.0
            return (
                -a.net_sales_minor,
                -len(a.completed_order_ids),
                -qualified_rating,
                a.seller_id,
            )

        eligible_accs.sort(key=_sort_key)
        rank_by_seller = {acc.seller_id: idx + 1 for idx, acc in enumerate(eligible_accs)}
        eligible_nets = [acc.net_sales_minor for acc in eligible_accs]

        for sid in approved_ids:
            acc = acc_by_seller[sid]
            assert acc.completed_order_ids is not None
            assert acc.accepted_order_ids is not None
            assert acc.fulfilled_order_ids is not None

            if scope != "all" and acc.net_sales_minor == 0 and len(acc.accepted_order_ids) == 0:
                continue

            raw_avg, r_count = ratings_by_seller.get(sid, (None, 0))
            rank = rank_by_seller.get(sid)
            accepted_cnt = len(acc.accepted_order_ids)
            fulfilled_cnt = len(acc.fulfilled_order_ids)
            public_avg, computed_score, breakdown = _compute_score_and_breakdown(
                net_sales_minor=acc.net_sales_minor,
                accepted_cnt=accepted_cnt,
                fulfilled_cnt=fulfilled_cnt,
                raw_avg=raw_avg,
                rating_count=r_count,
                rank=rank,
                eligible_nets=eligible_nets,
                min_reviews=min_reviews,
            )

            db.add(
                SalesSummary(
                    seller_id=sid,
                    period=period,
                    period_start=bounds.start_utc,
                    period_end=bounds.end_utc,
                    scope=scope,
                    net_sales_minor=acc.net_sales_minor,
                    completed_orders=len(acc.completed_order_ids),
                    accepted_orders=accepted_cnt,
                    fulfilled_orders=fulfilled_cnt,
                    rating_avg=public_avg,
                    rating_count=r_count,
                    score=computed_score if score_enabled else None,
                    score_breakdown=breakdown,
                    rank=rank,
                    computed_at=computed_now,
                )
            )
            written_count += 1

    db.flush()
    return written_count


def rebuild_all_rankings_and_badges(
    db: Session,
    *,
    extra_reference_timestamps: list[datetime] | None = None,
) -> dict[str, int]:
    if db.get_bind().dialect.name == "postgresql":
        db.execute(sa.text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": 901005})

    refs = [now_utc()]
    if extra_reference_timestamps:
        for ts in extra_reference_timestamps:
            refs.append(coerce_utc(ts))

    week_start_raw = str(settings_service.get_setting_value(db, "leaderboard.weekStartsOn"))
    week_starts_on: WeekStart = "SUN" if week_start_raw == "SUN" else "MON"

    seen_weeks: set[datetime] = set()
    seen_months: set[datetime] = set()
    total_summaries = 0

    for ref in refs:
        wb = week_bounds_eat(ref, week_starts_on)
        if wb.start_utc not in seen_weeks:
            seen_weeks.add(wb.start_utc)
            total_summaries += rebuild_period_summaries(
                db, period=RankPeriod.WEEK, reference_utc=ref
            )

        mb = month_bounds_eat(ref)
        if mb.start_utc not in seen_months:
            seen_months.add(mb.start_utc)
            total_summaries += rebuild_period_summaries(
                db, period=RankPeriod.MONTH, reference_utc=ref
            )

    total_summaries += rebuild_period_summaries(db, period=RankPeriod.ALL_TIME)
    total_badges = rebuild_all_badges(db)
    invalidate_public_cache()
    return {"summariesWritten": total_summaries, "badgesActive": total_badges}


def _rerank_summary_slice(
    db: Session,
    *,
    period: RankPeriod,
    period_start: datetime,
    scope: str,
    min_orders_to_rank: int,
    min_reviews: int,
    score_enabled: bool,
) -> None:
    """Recompute ranks and percentiles across an existing `(period, period_start, scope)` slice."""
    rows = list(
        db.execute(
            sa.select(SalesSummary)
            .join(SellerProfile, SalesSummary.seller_id == SellerProfile.id)
            .join(User, SellerProfile.user_id == User.id)
            .where(
                SalesSummary.period == period,
                SalesSummary.scope == scope,
                SellerProfile.status == SellerStatus.APPROVED,
                User.status == UserStatus.ACTIVE,
            )
        )
        .scalars()
        .all()
    )
    slice_rows = [r for r in rows if coerce_utc(r.period_start) == period_start]
    if not slice_rows:
        return

    seller_ids = [r.seller_id for r in slice_rows]
    rating_rows = db.execute(
        sa.select(
            Review.seller_id,
            sa.func.avg(Review.product_stars),
            sa.func.count(Review.id),
        )
        .where(
            Review.seller_id.in_(seller_ids),
            Review.status == ReviewStatus.VISIBLE,
        )
        .group_by(Review.seller_id)
    ).all()
    ratings_by_seller: dict[str, tuple[float | None, int]] = {}
    for sid, avg_val, cnt_val in rating_rows:
        raw_avg = round(float(avg_val), 4) if avg_val is not None else None
        ratings_by_seller[str(sid)] = (raw_avg, int(cnt_val))

    eligible_rows = [
        r for r in slice_rows if r.completed_orders >= min_orders_to_rank and r.net_sales_minor > 0
    ]

    def _row_sort_key(r: SalesSummary) -> tuple[int, int, float, str]:
        raw_avg, r_count = ratings_by_seller.get(r.seller_id, (r.rating_avg, r.rating_count))
        qualified_rating = raw_avg if (r_count >= min_reviews and raw_avg is not None) else -1.0
        return (-r.net_sales_minor, -r.completed_orders, -qualified_rating, r.seller_id)

    eligible_rows.sort(key=_row_sort_key)
    rank_by_seller = {r.seller_id: idx + 1 for idx, r in enumerate(eligible_rows)}
    eligible_nets = [r.net_sales_minor for r in eligible_rows]

    for row in slice_rows:
        new_rank = rank_by_seller.get(row.seller_id)
        raw_avg, r_count = ratings_by_seller.get(row.seller_id, (row.rating_avg, row.rating_count))
        public_avg, computed_score, breakdown = _compute_score_and_breakdown(
            net_sales_minor=row.net_sales_minor,
            accepted_cnt=row.accepted_orders,
            fulfilled_cnt=row.fulfilled_orders,
            raw_avg=raw_avg,
            rating_count=r_count,
            rank=new_rank,
            eligible_nets=eligible_nets,
            min_reviews=min_reviews,
        )
        new_score = computed_score if score_enabled else None
        if (
            row.rank != new_rank
            or row.score != new_score
            or row.rating_avg != public_avg
            or row.rating_count != r_count
            or row.score_breakdown != breakdown
        ):
            row.rank = new_rank
            row.score = new_score
            row.rating_avg = public_avg
            row.rating_count = r_count
            row.score_breakdown = breakdown


def recompute_on_seller_change(
    db: Session,
    seller_id: str,
    *,
    reference_timestamps: list[datetime] | None = None,
) -> None:
    """Incrementally recompute `SalesSummary` for one seller without taking a global DB lock."""
    seller_stmt = sa.select(SellerProfile).where(SellerProfile.id == seller_id)
    if db.get_bind().dialect.name == "postgresql":
        seller_stmt = seller_stmt.with_for_update()
    seller = db.execute(seller_stmt).scalar_one_or_none()
    owner = db.get(User, seller.user_id) if seller is not None else None

    if (
        seller is None
        or seller.status != SellerStatus.APPROVED
        or owner is None
        or owner.status != UserStatus.ACTIVE
    ):
        db.execute(sa.delete(SalesSummary).where(SalesSummary.seller_id == seller_id))
        db.execute(sa.delete(SellerBadge).where(SellerBadge.seller_id == seller_id))
        db.flush()
        invalidate_public_cache()
        return

    now = now_utc()
    week_start_raw = str(settings_service.get_setting_value(db, "leaderboard.weekStartsOn"))
    week_starts_on: WeekStart = "SUN" if week_start_raw == "SUN" else "MON"
    min_reviews = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    min_orders_to_rank = int(settings_service.get_setting_value(db, "leaderboard.minOrdersToRank"))
    score_enabled = bool(settings_service.get_setting_value(db, "ranking.scoreEnabled"))
    hold_days = int(settings_service.get_setting_value(db, "ranking.holdDays"))
    hold_cutoff = now - timedelta(days=hold_days)

    refs = [now]
    if reference_timestamps:
        for ts in reference_timestamps:
            refs.append(coerce_utc(ts))

    period_targets: dict[tuple[RankPeriod, datetime], PeriodBounds] = {}
    for ref in refs:
        wb = week_bounds_eat(ref, week_starts_on)
        period_targets[(RankPeriod.WEEK, wb.start_utc)] = wb
        mb = month_bounds_eat(ref)
        period_targets[(RankPeriod.MONTH, mb.start_utc)] = mb
    ab = all_time_bounds()
    period_targets[(RankPeriod.ALL_TIME, ab.start_utc)] = ab

    recent_cutoff = now - timedelta(days=35)
    existing_recent = db.execute(
        sa.select(SalesSummary.period, SalesSummary.period_start)
        .where(
            SalesSummary.seller_id == seller_id,
            SalesSummary.period.in_([RankPeriod.WEEK, RankPeriod.MONTH]),
        )
        .distinct()
    ).all()
    for p, p_start in existing_recent:
        utc_start = coerce_utc(p_start)
        if utc_start >= recent_cutoff and (p, utc_start) not in period_targets:
            period_targets[(p, utc_start)] = resolve_period_bounds(p, utc_start, week_starts_on)

    avg_val, cnt_val = db.execute(
        sa.select(
            sa.func.avg(Review.product_stars),
            sa.func.count(Review.id),
        ).where(
            Review.seller_id == seller_id,
            Review.status == ReviewStatus.VISIBLE,
        )
    ).one()
    r_count = int(cnt_val or 0)
    raw_avg = round(float(avg_val), 4) if avg_val is not None else None

    seller_items = list(
        db.execute(
            sa.select(OrderItem)
            .options(
                joinedload(OrderItem.product),
                joinedload(OrderItem.shipment),
                joinedload(OrderItem.order),
                selectinload(OrderItem.refunds),
            )
            .join(Order, OrderItem.order_id == Order.id)
            .where(
                OrderItem.seller_id == seller_id,
                Order.payment_status == PaymentStatus.SUCCESS,
            )
        )
        .scalars()
        .unique()
        .all()
    )

    active_category_ids = {
        c_id
        for c_id in db.execute(sa.select(Category.id).where(Category.is_active.is_(True)))
        .scalars()
        .all()
    }
    touched_categories = {
        item.product.category_id
        for item in seller_items
        if item.product.category_id in active_category_ids
    }
    computed_now = now_utc()

    for (period, period_start), bounds in period_targets.items():
        existing_rows = list(
            db.execute(
                sa.select(SalesSummary).where(
                    SalesSummary.seller_id == seller_id,
                    SalesSummary.period == period,
                )
            )
            .scalars()
            .all()
        )
        prev_scopes: set[str] = set()
        for old_row in existing_rows:
            if coerce_utc(old_row.period_start) == period_start:
                prev_scopes.add(old_row.scope)
                db.delete(old_row)
        db.flush()

        candidate_scopes = ["all", *sorted(touched_categories)]
        affected_scopes: set[str] = set(prev_scopes)

        for scope in candidate_scopes:
            acc = _SellerAccumulator(seller_id=seller_id)
            for item in seller_items:
                if scope != "all" and item.product.category_id != scope:
                    continue
                _accumulate_item_for_bounds(
                    acc,
                    item,
                    bounds,
                    hold_days=hold_days,
                    hold_cutoff=hold_cutoff,
                )

            assert acc.completed_order_ids is not None
            assert acc.accepted_order_ids is not None
            assert acc.fulfilled_order_ids is not None
            if scope != "all" and acc.net_sales_minor == 0 and len(acc.accepted_order_ids) == 0:
                continue

            affected_scopes.add(scope)
            accepted_cnt = len(acc.accepted_order_ids)
            fulfilled_cnt = len(acc.fulfilled_order_ids)
            public_avg, computed_score, breakdown = _compute_score_and_breakdown(
                net_sales_minor=acc.net_sales_minor,
                accepted_cnt=accepted_cnt,
                fulfilled_cnt=fulfilled_cnt,
                raw_avg=raw_avg,
                rating_count=r_count,
                rank=None,
                eligible_nets=[],
                min_reviews=min_reviews,
            )
            db.add(
                SalesSummary(
                    seller_id=seller_id,
                    period=period,
                    period_start=bounds.start_utc,
                    period_end=bounds.end_utc,
                    scope=scope,
                    net_sales_minor=acc.net_sales_minor,
                    completed_orders=len(acc.completed_order_ids),
                    accepted_orders=accepted_cnt,
                    fulfilled_orders=fulfilled_cnt,
                    rating_avg=public_avg,
                    rating_count=r_count,
                    score=computed_score if score_enabled else None,
                    score_breakdown=breakdown,
                    rank=None,
                    computed_at=computed_now,
                )
            )
        db.flush()

        for scope in affected_scopes:
            _rerank_summary_slice(
                db,
                period=period,
                period_start=period_start,
                scope=scope,
                min_orders_to_rank=min_orders_to_rank,
                min_reviews=min_reviews,
                score_enabled=score_enabled,
            )

    db.flush()
    rebuild_all_badges(db)
    invalidate_public_cache()


register_sales_recompute_hook(recompute_on_seller_change)


def set_order_item_rank_exclusion(
    db: Session,
    *,
    item_id: str,
    exclude: bool,
    reason: str | None,
    actor_id: str,
) -> None:
    """Exclude or restore an `OrderItem` from public rankings (`BUSINESS_RULES.md` §14)."""
    item = db.get(OrderItem, item_id)
    if item is None:
        raise NotFoundError("Order item not found.")

    now = now_utc()
    if exclude:
        cleaned = (reason or "").strip()
        item.rank_excluded_at = now
        item.rank_excluded_reason = cleaned or "Excluded by admin"
        action = "order_item.rank_exclude"
    else:
        item.rank_excluded_at = None
        item.rank_excluded_reason = None
        action = "order_item.rank_include"

    db.add(
        OrderEvent(
            order_id=item.order_id,
            shipment_id=item.shipment_id,
            order_item_id=item.id,
            type=OrderEventType.RANK_EXCLUSION_CHANGED,
            from_status="INCLUDED" if exclude else "EXCLUDED",
            to_status="EXCLUDED" if exclude else "INCLUDED",
            actor_id=actor_id,
            actor_role="ADMIN",
            note=item.rank_excluded_reason if exclude else "Restored to rankings",
        )
    )
    record_audit(
        db,
        actor_id=actor_id,
        action=action,
        entity_type="OrderItem",
        entity_id=item.id,
        details={
            "orderId": item.order_id,
            "sellerId": item.seller_id,
            "excluded": exclude,
            "reason": reason,
        },
    )
    recompute_on_seller_change(
        db,
        item.seller_id,
        reference_timestamps=[item.delivered_at] if item.delivered_at is not None else None,
    )
    db.flush()


def get_public_leaderboard(
    db: Session,
    *,
    period: RankPeriod = RankPeriod.MONTH,
    category_slug: str | None = None,
    city: str | None = None,
    region: str | None = None,
    reference_utc: datetime | None = None,
    limit: int = 50,
    page: int = 1,
    page_size: int | None = None,
) -> LeaderboardResponse:
    effective_page = max(1, page)
    effective_page_size = min(50, max(1, page_size if page_size is not None else limit))
    offset = (effective_page - 1) * effective_page_size
    ref = reference_utc if reference_utc is not None else now_utc()
    week_start_raw = str(settings_service.get_setting_value(db, "leaderboard.weekStartsOn"))
    week_starts_on: WeekStart = "SUN" if week_start_raw == "SUN" else "MON"
    sales_display = str(settings_service.get_setting_value(db, "leaderboard.salesDisplay"))
    bands_minor: list[int] = list(settings_service.get_setting_value(db, "leaderboard.bandsMinor"))
    min_reviews = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    score_enabled = bool(settings_service.get_setting_value(db, "ranking.scoreEnabled"))

    bounds = resolve_period_bounds(period, ref, week_starts_on)

    scope = "all"
    scope_label = "all"
    if category_slug and category_slug.strip():
        cat = db.execute(
            sa.select(Category).where(
                Category.slug == category_slug.strip(),
                Category.is_active.is_(True),
            )
        ).scalar_one_or_none()
        if cat is None:
            return LeaderboardResponse(
                period=period,
                scope=category_slug.strip(),
                timezone=EAT_TZ_NAME,
                week_starts_on=week_starts_on,
                period_start_eat=to_eat(bounds.start_utc),
                period_end_eat=to_eat(bounds.end_utc) if bounds.end_utc else None,
                sales_display_mode=sales_display,
                score_enabled=score_enabled,
                min_count_to_show_rating=min_reviews,
                entries=[],
                page=effective_page,
                page_size=effective_page_size,
                total=0,
            )
        scope = cat.id
        scope_label = cat.slug

    leaderboard_stmt = (
        sa.select(SalesSummary)
        .join(SellerProfile, SalesSummary.seller_id == SellerProfile.id)
        .join(User, SellerProfile.user_id == User.id)
        .options(
            joinedload(SalesSummary.seller).selectinload(SellerProfile.categories),
            joinedload(SalesSummary.seller).selectinload(SellerProfile.badges),
            joinedload(SalesSummary.seller).joinedload(SellerProfile.user),
        )
        .where(
            SalesSummary.period == period,
            SalesSummary.scope == scope,
            SalesSummary.rank.is_not(None),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    )
    if db.get_bind().dialect.name == "postgresql":
        leaderboard_stmt = leaderboard_stmt.where(SalesSummary.period_start == bounds.start_utc)

    all_period_rows = list(db.execute(leaderboard_stmt).scalars().unique().all())

    matching = [
        r
        for r in all_period_rows
        if coerce_utc(r.period_start) == bounds.start_utc
        and r.seller.status == SellerStatus.APPROVED
        and r.seller.user.status == UserStatus.ACTIVE
    ]

    if city and city.strip():
        target_city = normalize_city_key(city)
        matching = [r for r in matching if normalize_city_key(r.seller.city) == target_city]
    if region and region.strip():
        target_reg = region.strip().lower()
        matching = [r for r in matching if (r.seller.region or "").lower() == target_reg]

    matching.sort(key=lambda r: (r.rank or 999_999, r.seller_id))
    total_matching = len(matching)
    paged_rows = matching[offset : offset + effective_page_size]

    is_location_filtered = bool((city and city.strip()) or (region and region.strip()))
    entries: list[LeaderboardEntryResponse] = []
    for idx, row in enumerate(paged_rows):
        seller = row.seller
        display_rank = (
            offset + idx + 1 if is_location_filtered else int(row.rank or (offset + idx + 1))
        )
        band_label = format_sales_band(row.net_sales_minor, bands_minor)
        exact_minor = row.net_sales_minor if sales_display == "EXACT" else None
        badge_types = sorted(
            {b.type for b in seller.badges if b.scope in {"all", scope}},
            key=lambda b: b.value,
        )
        entries.append(
            LeaderboardEntryResponse(
                rank=display_rank,
                seller_id=seller.id,
                shop_name=seller.shop_name,
                slug=seller.slug,
                city=seller.city,
                region=seller.region,
                profile_image_url=seller.profile_image_url,
                categories=[CategoryResponse.model_validate(c) for c in seller.categories],
                sales_display_mode=sales_display,
                sales_band_label=band_label,
                exact_net_sales_minor=exact_minor,
                completed_orders=row.completed_orders,
                rating_avg=row.rating_avg,
                rating_count=row.rating_count,
                min_count_to_show_rating=min_reviews,
                score_enabled=score_enabled,
                performance_score=row.score if score_enabled else None,
                badges=badge_types,
            )
        )

    return LeaderboardResponse(
        period=period,
        scope=scope_label,
        timezone=EAT_TZ_NAME,
        week_starts_on=week_starts_on,
        period_start_eat=to_eat(bounds.start_utc),
        period_end_eat=to_eat(bounds.end_utc) if bounds.end_utc else None,
        sales_display_mode=sales_display,
        score_enabled=score_enabled,
        min_count_to_show_rating=min_reviews,
        entries=entries,
        page=effective_page,
        page_size=effective_page_size,
        total=total_matching,
    )


def get_seller_performance(db: Session, seller: SellerProfile) -> SellerPerformanceResponse:
    ref = now_utc()
    week_start_raw = str(settings_service.get_setting_value(db, "leaderboard.weekStartsOn"))
    week_starts_on: WeekStart = "SUN" if week_start_raw == "SUN" else "MON"
    bands_minor: list[int] = list(settings_service.get_setting_value(db, "leaderboard.bandsMinor"))
    min_reviews = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    score_enabled = bool(settings_service.get_setting_value(db, "ranking.scoreEnabled"))

    has_any = (
        db.execute(
            sa.select(SalesSummary.id)
            .where(SalesSummary.seller_id == seller.id, SalesSummary.scope == "all")
            .limit(1)
        ).scalar_one_or_none()
        is not None
    )
    if not has_any:
        recompute_on_seller_change(db, seller.id)
        db.flush()

    all_rows = list(
        db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id == seller.id,
                SalesSummary.scope == "all",
            )
        )
        .scalars()
        .all()
    )

    period_items: list[SellerPeriodPerformanceItem] = []
    for p in (RankPeriod.WEEK, RankPeriod.MONTH, RankPeriod.ALL_TIME):
        bounds = resolve_period_bounds(p, ref, week_starts_on)
        row = next(
            (
                r
                for r in all_rows
                if r.period == p and coerce_utc(r.period_start) == bounds.start_utc
            ),
            None,
        )
        net_minor = row.net_sales_minor if row is not None else 0
        comp_orders = row.completed_orders if row is not None else 0
        acc_orders = row.accepted_orders if row is not None else 0
        ful_orders = row.fulfilled_orders if row is not None else 0
        fulfil_pct = round((ful_orders * 100.0) / acc_orders, 2) if acc_orders > 0 else 100.0

        period_items.append(
            SellerPeriodPerformanceItem(
                period=p,
                period_start_eat=to_eat(bounds.start_utc),
                period_end_eat=to_eat(bounds.end_utc) if bounds.end_utc else None,
                rank=row.rank if row is not None else None,
                net_sales_minor=net_minor,
                sales_band_label=format_sales_band(net_minor, bands_minor),
                completed_orders=comp_orders,
                accepted_orders=acc_orders,
                fulfilled_orders=ful_orders,
                fulfilment_rate_pct=fulfil_pct,
                rating_avg=row.rating_avg if row is not None else None,
                rating_count=row.rating_count if row is not None else 0,
                score_enabled=score_enabled,
                score=row.score if (row is not None and score_enabled) else None,
                score_breakdown=row.score_breakdown if row is not None else None,
            )
        )

    badges = list(
        db.execute(
            sa.select(SellerBadge)
            .where(SellerBadge.seller_id == seller.id)
            .order_by(SellerBadge.awarded_at.desc())
        )
        .scalars()
        .all()
    )

    return SellerPerformanceResponse(
        timezone=EAT_TZ_NAME,
        min_count_to_show_rating=min_reviews,
        score_enabled=score_enabled,
        badges=[
            SellerBadgeResponse(type=b.type, scope=b.scope, awarded_at=b.awarded_at) for b in badges
        ],
        periods=period_items,
    )

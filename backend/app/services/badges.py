"""Configurable artisan badge evaluation (`SellerBadge`).

Implements BUSINESS_RULES.md §10:
- TOP_SELLER: rank <= `badges.topSellerRank` by net sales for `"all"` or category scope
- RISING_ARTISAN: approved within `leaderboard.newArtisanDays`, >= 1 eligible delivered sale,
  and shop is APPROVED
- HIGHLY_RATED: review avg >= `badges.highlyRatedMin` and count >= `badges.highlyRatedMinCount`
- TRUSTED_SELLER: admin verified (`verified_at IS NOT NULL`), APPROVED, accepted_orders >= 1,
  and fulfilment rate >= `badges.trustedFulfilmentMin`%
"""

from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.dates import EPOCH_UTC, coerce_utc, now_utc
from app.models.enums import BadgeType, RankPeriod, SellerStatus, UserStatus
from app.models.seller import SellerProfile
from app.models.trust import SalesSummary, SellerBadge
from app.models.user import User
from app.services import settings as settings_service


def rebuild_all_badges(db: Session) -> int:
    """Recompute `SellerBadge` rows for all sellers from `ALL_TIME` `SalesSummary` snapshots.

    Runs inside the caller's DB transaction (does not commit on its own).
    """
    top_rank_cutoff = int(settings_service.get_setting_value(db, "badges.topSellerRank"))
    new_days = int(settings_service.get_setting_value(db, "leaderboard.newArtisanDays"))
    highly_rated_min = float(settings_service.get_setting_value(db, "badges.highlyRatedMin"))
    highly_rated_count = int(settings_service.get_setting_value(db, "badges.highlyRatedMinCount"))
    trusted_fulfil_min = int(settings_service.get_setting_value(db, "badges.trustedFulfilmentMin"))

    now = now_utc()
    rising_cutoff = now - timedelta(days=new_days)

    sellers = list(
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
    seller_by_id = {s.id: s for s in sellers}

    all_time_summaries = list(
        db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.period_start == EPOCH_UTC,
            )
        )
        .scalars()
        .all()
    )

    desired_badges: set[tuple[str, BadgeType, str]] = set()

    for summary in all_time_summaries:
        seller = seller_by_id.get(summary.seller_id)
        if seller is None:
            continue

        # 1. TOP_SELLER (for `"all"` and per-category scopes)
        if (
            summary.rank is not None
            and summary.rank <= top_rank_cutoff
            and summary.net_sales_minor > 0
        ):
            desired_badges.add((seller.id, BadgeType.TOP_SELLER, summary.scope))

        if summary.scope != "all":
            continue

        # 2. RISING_ARTISAN (global `"all"` scope)
        if (
            seller.approved_at is not None
            and coerce_utc(seller.approved_at) >= rising_cutoff
            and summary.completed_orders >= 1
            and summary.net_sales_minor > 0
        ):
            desired_badges.add((seller.id, BadgeType.RISING_ARTISAN, "all"))

        # 3. HIGHLY_RATED
        if (
            summary.rating_avg is not None
            and summary.rating_count >= highly_rated_count
            and summary.rating_avg >= highly_rated_min
        ):
            desired_badges.add((seller.id, BadgeType.HIGHLY_RATED, "all"))

        # 4. TRUSTED_SELLER
        if seller.verified_at is not None and summary.accepted_orders >= 1:
            fulfil_pct = (summary.fulfilled_orders * 100.0) / summary.accepted_orders
            if fulfil_pct >= trusted_fulfil_min:
                desired_badges.add((seller.id, BadgeType.TRUSTED_SELLER, "all"))

    existing_rows = list(db.execute(sa.select(SellerBadge)).scalars().all())
    existing_map = {(b.seller_id, b.type, b.scope): b for b in existing_rows}

    # Remove badges no longer earned (e.g. after refund, hidden review, or suspension)
    for key, badge_row in existing_map.items():
        if key not in desired_badges:
            db.delete(badge_row)

    # Insert newly earned badges while preserving original `awarded_at` for existing ones
    for sid, btype, scope in desired_badges:
        if (sid, btype, scope) not in existing_map:
            db.add(
                SellerBadge(
                    seller_id=sid,
                    type=btype,
                    scope=scope,
                    awarded_at=now,
                )
            )

    db.flush()
    return len(desired_badges)

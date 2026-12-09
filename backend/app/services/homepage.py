"""Homepage curation CRUD (admin) and public homepage feed assembly."""

from datetime import timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.cache import invalidate_public_cache
from app.core.dates import coerce_utc, now_utc
from app.core.exceptions import NotFoundError, ValidationAppError
from app.models.catalogue import Category, Product
from app.models.commerce import Order, OrderItem
from app.models.enums import (
    FeatureType,
    ItemStatus,
    PaymentStatus,
    ProductStatus,
    SellerStatus,
    UserStatus,
)
from app.models.platform import HomepageFeature
from app.models.seller import SellerProfile
from app.models.user import User
from app.services import catalogue as catalogue_service
from app.services import products as products_service
from app.services import sellers as sellers_service
from app.services import settings as settings_service
from app.services.audit import record_audit


def list_admin_homepage_features(db: Session) -> list[HomepageFeature]:
    stmt = sa.select(HomepageFeature).order_by(
        HomepageFeature.position.asc(), HomepageFeature.created_at.asc()
    )
    return list(db.execute(stmt).scalars().all())


def create_homepage_feature(
    db: Session,
    *,
    feature_type: FeatureType,
    ref_id: str | None,
    payload: dict[str, Any] | None,
    position: int | None,
    is_active: bool,
    actor_id: str,
) -> HomepageFeature:
    cleaned_ref = ref_id.strip() if ref_id else None
    if feature_type in {FeatureType.PRODUCT, FeatureType.ARTISAN, FeatureType.CATEGORY}:
        if not cleaned_ref:
            raise ValidationAppError(
                f"refId is required when feature type is {feature_type.value}."
            )
    elif feature_type == FeatureType.BANNER and (
        not payload or not str(payload.get("title", "")).strip()
    ):
        raise ValidationAppError("Banner payload must include a non-empty 'title'.")

    if position is None:
        max_pos = db.execute(sa.select(sa.func.max(HomepageFeature.position))).scalar_one()
        next_pos = 0 if max_pos is None else int(max_pos) + 1
    else:
        next_pos = position

    row = HomepageFeature(
        type=feature_type,
        ref_id=cleaned_ref,
        payload=payload,
        position=next_pos,
        is_active=is_active,
    )
    db.add(row)
    db.flush()

    record_audit(
        db,
        actor_id=actor_id,
        action="homepage.create",
        entity_type="HomepageFeature",
        entity_id=row.id,
        metadata={
            "type": row.type.value,
            "refId": row.ref_id,
            "position": row.position,
            "isActive": row.is_active,
        },
    )
    db.refresh(row)
    invalidate_public_cache()
    return row


def update_homepage_feature(
    db: Session,
    *,
    feature_id: str,
    payload: dict[str, Any] | None = None,
    position: int | None = None,
    is_active: bool | None = None,
    actor_id: str,
) -> HomepageFeature:
    row = db.get(HomepageFeature, feature_id)
    if row is None:
        raise NotFoundError("Homepage feature not found.")

    if payload is not None:
        row.payload = payload
    if position is not None:
        row.position = position
    if is_active is not None:
        row.is_active = is_active

    record_audit(
        db,
        actor_id=actor_id,
        action="homepage.update",
        entity_type="HomepageFeature",
        entity_id=row.id,
        metadata={"position": row.position, "isActive": row.is_active},
    )
    db.flush()
    db.refresh(row)
    invalidate_public_cache()
    return row


def delete_homepage_feature(
    db: Session,
    *,
    feature_id: str,
    actor_id: str,
) -> None:
    row = db.get(HomepageFeature, feature_id)
    if row is None:
        raise NotFoundError("Homepage feature not found.")

    record_audit(
        db,
        actor_id=actor_id,
        action="homepage.delete",
        entity_type="HomepageFeature",
        entity_id=row.id,
        metadata={"type": row.type.value, "refId": row.ref_id},
    )
    db.delete(row)
    db.flush()
    invalidate_public_cache()


def list_new_artisans(db: Session, *, limit: int = 8) -> list[SellerProfile]:
    """Return approved active sellers within `leaderboard.newArtisanDays` or with
    fewer than `leaderboard.minOrdersToRank` eligible delivered paid orders.
    """
    new_days = int(settings_service.get_setting_value(db, "leaderboard.newArtisanDays"))
    min_orders = int(settings_service.get_setting_value(db, "leaderboard.minOrdersToRank"))
    cutoff = now_utc() - timedelta(days=new_days)

    stmt = (
        sa.select(SellerProfile)
        .join(User, SellerProfile.user_id == User.id)
        .options(selectinload(SellerProfile.categories))
        .where(
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
        .order_by(SellerProfile.approved_at.desc(), SellerProfile.id.asc())
    )
    approved_sellers = list(db.execute(stmt).scalars().unique().all())
    if not approved_sellers:
        return []

    seller_ids = [s.id for s in approved_sellers]
    eligible_counts_rows = db.execute(
        sa.select(OrderItem.seller_id, sa.func.count(sa.distinct(OrderItem.order_id)))
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            OrderItem.seller_id.in_(seller_ids),
            OrderItem.status == ItemStatus.DELIVERED,
            Order.payment_status == PaymentStatus.SUCCESS,
            (OrderItem.unit_price_minor * OrderItem.quantity) > OrderItem.refunded_minor,
        )
        .group_by(OrderItem.seller_id)
    ).all()
    eligible_by_seller = {str(sid): int(cnt) for sid, cnt in eligible_counts_rows}

    result: list[SellerProfile] = []
    for seller in approved_sellers:
        approved_recent = (
            seller.approved_at is not None and coerce_utc(seller.approved_at) >= cutoff
        )
        eligible_orders = eligible_by_seller.get(seller.id, 0)
        if approved_recent or eligible_orders < min_orders:
            result.append(seller)
        if len(result) >= limit:
            break
    return result


def get_public_homepage_feed(db: Session) -> dict[str, Any]:
    active_features = list(
        db.execute(
            sa.select(HomepageFeature)
            .where(HomepageFeature.is_active.is_(True))
            .order_by(HomepageFeature.position.asc(), HomepageFeature.created_at.asc())
        )
        .scalars()
        .all()
    )

    banners = [
        {
            "id": f.id,
            "payload": f.payload or {},
            "position": f.position,
        }
        for f in active_features
        if f.type == FeatureType.BANNER and f.payload
    ]

    categories = catalogue_service.list_public_categories(db)

    # Curated featured products
    curated_product_ids = [
        f.ref_id for f in active_features if f.type == FeatureType.PRODUCT and f.ref_id
    ]
    featured_products: list[Product] = []
    if curated_product_ids:
        rows = list(
            db.execute(
                sa.select(Product)
                .join(SellerProfile, Product.seller_id == SellerProfile.id)
                .join(User, SellerProfile.user_id == User.id)
                .join(Category, Product.category_id == Category.id)
                .options(
                    joinedload(Product.category),
                    joinedload(Product.seller),
                    selectinload(Product.images),
                )
                .where(
                    Product.id.in_(curated_product_ids),
                    Product.status == ProductStatus.PUBLISHED,
                    Product.deleted_at.is_(None),
                    SellerProfile.status == SellerStatus.APPROVED,
                    User.status == UserStatus.ACTIVE,
                    Category.is_active.is_(True),
                )
            )
            .scalars()
            .unique()
            .all()
        )
        by_id = {p.id: p for p in rows}
        featured_products = [by_id[pid] for pid in curated_product_ids if pid in by_id]

    new_arrivals, _ = products_service.list_public_products(db, limit=8, offset=0, sort="newest")
    if not featured_products:
        featured_products = new_arrivals[:4]

    # Curated featured artisans
    curated_artisan_ids = [
        f.ref_id for f in active_features if f.type == FeatureType.ARTISAN and f.ref_id
    ]
    featured_artisans: list[SellerProfile] = []
    if curated_artisan_ids:
        artisan_rows = list(
            db.execute(
                sa.select(SellerProfile)
                .join(User, SellerProfile.user_id == User.id)
                .options(selectinload(SellerProfile.categories))
                .where(
                    SellerProfile.id.in_(curated_artisan_ids),
                    SellerProfile.status == SellerStatus.APPROVED,
                    User.status == UserStatus.ACTIVE,
                )
            )
            .scalars()
            .unique()
            .all()
        )
        artisan_by_id = {a.id: a for a in artisan_rows}
        featured_artisans = [
            artisan_by_id[aid] for aid in curated_artisan_ids if aid in artisan_by_id
        ]

    new_artisans = list_new_artisans(db, limit=6)

    return {
        "banners": banners,
        "categories": categories,
        "featured_products": featured_products,
        "new_arrivals": new_arrivals,
        "featured_artisans": featured_artisans,
        "new_artisans": new_artisans,
    }


__all__ = [
    "create_homepage_feature",
    "delete_homepage_feature",
    "get_public_homepage_feed",
    "list_admin_homepage_features",
    "list_new_artisans",
    "sellers_service",
    "update_homepage_feature",
]

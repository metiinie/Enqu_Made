"""Verified-buyer Review service (`BUSINESS_RULES.md` §7).

Enforces:
- Verified buyer of a `DELIVERED` `OrderItem` on a `PaymentStatus.SUCCESS` order only.
- Submission strictly within `reviews.windowDays` (default 60) of `delivered_at`.
- Unique per `order_item_id` (no duplicate reviews).
- Self-review blocked.
- Buyer edits permitted strictly within `reviews.editWindowDays` (default 7).
- Seller can post at most ONE public reply (max 1000 chars); seller CANNOT delete or hide reviews.
- Admin can hide (`HIDDEN`) with a mandatory reason + `AuditLog`, or restore (`VISIBLE`).
- Create/edit/hide/restore recomputes seller `SalesSummary` & `SellerBadge`s atomically.
"""

from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.core.cache import invalidate_public_cache
from app.core.dates import coerce_utc, now_utc
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ValidationAppError,
    assert_owns,
)
from app.models.catalogue import Product
from app.models.commerce import OrderItem
from app.models.enums import (
    ItemStatus,
    PaymentStatus,
    ProductStatus,
    ReviewStatus,
    SellerStatus,
    UserStatus,
)
from app.models.seller import SellerProfile
from app.models.trust import Review
from app.models.user import User
from app.schemas.trust import (
    AdminReviewItemResponse,
    AdminReviewModerationRequest,
    PublicReviewItemResponse,
    PublicReviewListResponse,
    ReviewCreateRequest,
    ReviewUpdateRequest,
    SellerReviewReplyRequest,
)
from app.services import admin_notifications as admin_notifications_service
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email
from app.services.rankings import recompute_on_seller_change


def _load_review_with_relations(db: Session, review_id: str) -> Review:
    stmt = (
        sa.select(Review)
        .options(
            joinedload(Review.customer),
            joinedload(Review.product),
            joinedload(Review.seller).joinedload(SellerProfile.user),
        )
        .where(Review.id == review_id)
    )
    review = db.execute(stmt).scalar_one_or_none()
    if review is None:
        raise NotFoundError("Review not found.")
    return review


def to_public_review_item(review: Review) -> PublicReviewItemResponse:
    return PublicReviewItemResponse(
        id=review.id,
        order_item_id=review.order_item_id,
        product_id=review.product_id,
        product_title=review.product.title,
        product_slug=review.product.slug,
        seller_id=review.seller_id,
        seller_shop_name=review.seller.shop_name,
        author_name=review.customer.name,
        product_stars=review.product_stars,
        seller_stars=review.seller_stars,
        body=review.body,
        seller_response=review.seller_response,
        seller_responded_at=review.seller_responded_at,
        created_at=review.created_at,
        updated_at=review.updated_at,
    )


def to_admin_review_item(review: Review) -> AdminReviewItemResponse:
    return AdminReviewItemResponse(
        **to_public_review_item(review).model_dump(),
        author_email=review.customer.email,
        status=review.status,
        hidden_reason=review.hidden_reason,
    )


def create_verified_review(
    db: Session,
    *,
    user: User,
    data: ReviewCreateRequest,
) -> PublicReviewItemResponse:
    stmt = (
        sa.select(OrderItem)
        .options(
            joinedload(OrderItem.order),
            joinedload(OrderItem.seller).joinedload(SellerProfile.user),
            joinedload(OrderItem.product),
            joinedload(OrderItem.review),
        )
        .where(OrderItem.id == data.order_item_id)
    )
    item = db.execute(stmt).scalar_one_or_none()
    if item is None:
        raise NotFoundError("Order item not found.")

    assert_owns(item.order.customer_id, user.id, "order item")

    if item.seller.user_id == user.id:
        raise ForbiddenError("You cannot review your own shop.", code="SELF_REVIEW_FORBIDDEN")

    if (
        item.status != ItemStatus.DELIVERED
        or item.order.payment_status != PaymentStatus.SUCCESS
        or (item.unit_price_minor * item.quantity) <= item.refunded_minor
    ):
        raise ValidationAppError(
            "Only delivered items from verified paid orders can be reviewed.",
            code="ITEM_NOT_DELIVERED",
        )

    review_window_days = int(settings_service.get_setting_value(db, "reviews.windowDays"))
    if item.delivered_at is not None:
        review_deadline = coerce_utc(item.delivered_at) + timedelta(days=review_window_days)
        if now_utc() > review_deadline:
            raise ValidationAppError(
                f"Reviews must be submitted within {review_window_days} day(s) of delivery.",
                code="REVIEW_WINDOW_EXPIRED",
            )

    if item.review is not None:
        raise ConflictError(
            "You have already submitted a review for this order item.",
            code="DUPLICATE_REVIEW",
        )

    cleaned_body = data.body.strip() if data.body and data.body.strip() else None
    review = Review(
        order_item_id=item.id,
        customer_id=user.id,
        product_id=item.product_id,
        seller_id=item.seller_id,
        product_stars=data.product_stars,
        seller_stars=data.seller_stars,
        body=cleaned_body,
        status=ReviewStatus.VISIBLE,
    )
    db.add(review)
    db.flush()

    enqueue_email(
        db,
        to_email=item.seller.user.email,
        subject=f"New {data.product_stars}-star review on {item.product.title}",
        template="review.created",
        body_text=(
            f"Hello {item.seller.shop_name},\n\n"
            f"{user.name} left a {data.product_stars}-star review on '{item.product.title}'.\n"
        ),
        payload={"reviewId": review.id, "productId": item.product_id},
    )

    recompute_on_seller_change(db, item.seller_id)
    admin_notifications_service.create_admin_notification(
        db,
        kind="REVIEW_POSTED",
        severity="INFO",
        title=f"New {data.product_stars}-star review: {item.product.title}",
        message=(
            f"{user.name} left a {data.product_stars}-star verified review "
            f"for {item.seller.shop_name}."
        ),
        href="/admin/reviews",
        actor_user_id=user.id,
        actor_label=f"{user.name} ({user.email})",
        entity_type="Review",
        entity_id=review.id,
        details={
            "productId": item.product_id,
            "sellerId": item.seller_id,
            "stars": data.product_stars,
        },
    )
    db.flush()

    loaded = _load_review_with_relations(db, review.id)
    return to_public_review_item(loaded)


def update_buyer_review(
    db: Session,
    *,
    review_id: str,
    user: User,
    data: ReviewUpdateRequest,
) -> PublicReviewItemResponse:
    review = _load_review_with_relations(db, review_id)
    assert_owns(review.customer_id, user.id, "review")

    edit_window_days = int(settings_service.get_setting_value(db, "reviews.editWindowDays"))
    deadline = coerce_utc(review.created_at) + timedelta(days=edit_window_days)
    if now_utc() > deadline:
        raise ValidationAppError(
            f"Reviews can only be edited within {edit_window_days} day(s) of submission.",
            code="EDIT_WINDOW_EXPIRED",
        )

    if data.product_stars is not None:
        review.product_stars = data.product_stars
    if data.seller_stars is not None:
        review.seller_stars = data.seller_stars
    if data.body is not None:
        review.body = data.body.strip() or None

    db.flush()
    recompute_on_seller_change(db, review.seller_id)
    db.flush()

    reloaded = _load_review_with_relations(db, review.id)
    return to_public_review_item(reloaded)


def list_customer_reviews(db: Session, customer_id: str) -> list[PublicReviewItemResponse]:
    stmt = (
        sa.select(Review)
        .options(
            joinedload(Review.customer),
            joinedload(Review.product),
            joinedload(Review.seller),
        )
        .where(Review.customer_id == customer_id)
        .order_by(Review.created_at.desc(), Review.id.asc())
    )
    rows = list(db.execute(stmt).scalars().all())
    return [to_public_review_item(r) for r in rows]


def list_seller_reviews(db: Session, seller_id: str) -> list[PublicReviewItemResponse]:
    stmt = (
        sa.select(Review)
        .options(
            joinedload(Review.customer),
            joinedload(Review.product),
            joinedload(Review.seller),
        )
        .where(
            Review.seller_id == seller_id,
            Review.status == ReviewStatus.VISIBLE,
        )
        .order_by(Review.created_at.desc(), Review.id.asc())
    )
    rows = list(db.execute(stmt).scalars().all())
    return [to_public_review_item(r) for r in rows]


def reply_to_review_as_seller(
    db: Session,
    *,
    review_id: str,
    seller: SellerProfile,
    data: SellerReviewReplyRequest,
) -> PublicReviewItemResponse:
    review = _load_review_with_relations(db, review_id)
    assert_owns(review.seller_id, seller.id, "review")

    if review.seller_response is not None:
        raise ConflictError(
            "Sellers can post only one public reply per review.",
            code="ALREADY_REPLIED",
        )

    cleaned = data.reply.strip()
    if len(cleaned) < 2 or len(cleaned) > 1000:
        raise ValidationAppError("Reply must be between 2 and 1000 characters.")

    review.seller_response = cleaned
    review.seller_responded_at = now_utc()
    enqueue_email(
        db,
        to_email=review.customer.email,
        subject=f"{seller.shop_name} replied to your review",
        template="review.replied",
        body_text=(
            f"Hello {review.customer.name},\n\n"
            f"{seller.shop_name} posted a reply to your review on '{review.product.title}':\n"
            f"{cleaned}\n"
        ),
        payload={"reviewId": review.id, "sellerId": seller.id},
    )
    db.flush()
    invalidate_public_cache()
    return to_public_review_item(review)


def _list_paginated_public_reviews(
    db: Session,
    *,
    filter_expr: sa.ColumnElement[bool],
    page: int,
    page_size: int,
) -> PublicReviewListResponse:
    """Return SQL-aggregated rating stats and LIMIT/OFFSET-paginated public reviews."""
    min_count = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    avg_val, cnt_val = db.execute(
        sa.select(
            sa.func.avg(Review.product_stars),
            sa.func.count(Review.id),
        ).where(filter_expr, Review.status == ReviewStatus.VISIBLE)
    ).one()
    cnt = int(cnt_val or 0)
    avg = (
        round(float(avg_val), 2) if (cnt >= min_count and cnt > 0 and avg_val is not None) else None
    )

    eff_page = max(1, page)
    eff_size = min(50, max(1, page_size))
    offset = (eff_page - 1) * eff_size
    if offset < cnt:
        paged = list(
            db.execute(
                sa.select(Review)
                .options(
                    joinedload(Review.customer),
                    joinedload(Review.product),
                    joinedload(Review.seller),
                )
                .where(filter_expr, Review.status == ReviewStatus.VISIBLE)
                .order_by(Review.created_at.desc(), Review.id.asc())
                .limit(eff_size)
                .offset(offset)
            )
            .scalars()
            .all()
        )
    else:
        paged = []

    return PublicReviewListResponse(
        rating_avg=avg,
        rating_count=cnt,
        min_count_to_show_rating=min_count,
        items=[to_public_review_item(r) for r in paged],
        page=eff_page,
        page_size=eff_size,
        total=cnt,
    )


def list_public_reviews_for_product(
    db: Session,
    product_slug: str,
    *,
    page: int = 1,
    page_size: int = 24,
) -> PublicReviewListResponse:
    prod = db.execute(
        sa.select(Product)
        .join(SellerProfile, Product.seller_id == SellerProfile.id)
        .join(User, SellerProfile.user_id == User.id)
        .where(
            Product.slug == product_slug.strip(),
            Product.status == ProductStatus.PUBLISHED,
            Product.deleted_at.is_(None),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    ).scalar_one_or_none()
    if prod is None:
        raise NotFoundError("Product not found.")

    return _list_paginated_public_reviews(
        db,
        filter_expr=(Review.product_id == prod.id),
        page=page,
        page_size=page_size,
    )


def list_public_reviews_for_artisan(
    db: Session,
    seller_slug: str,
    *,
    page: int = 1,
    page_size: int = 24,
) -> PublicReviewListResponse:
    seller = db.execute(
        sa.select(SellerProfile)
        .join(User, SellerProfile.user_id == User.id)
        .where(
            SellerProfile.slug == seller_slug.strip(),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    ).scalar_one_or_none()
    if seller is None:
        raise NotFoundError("Artisan shop not found.")

    return _list_paginated_public_reviews(
        db,
        filter_expr=(Review.seller_id == seller.id),
        page=page,
        page_size=page_size,
    )


def list_admin_reviews(
    db: Session,
    *,
    status: ReviewStatus | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AdminReviewItemResponse], int]:
    filters: list[sa.ColumnElement[bool]] = []
    if status is not None:
        filters.append(Review.status == status)

    total = int(db.execute(sa.select(sa.func.count(Review.id)).where(*filters)).scalar_one())
    stmt = (
        sa.select(Review)
        .options(
            joinedload(Review.customer),
            joinedload(Review.product),
            joinedload(Review.seller),
        )
        .where(*filters)
        .order_by(Review.created_at.desc(), Review.id.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().all())
    return [to_admin_review_item(r) for r in rows], total


def moderate_admin_review(
    db: Session,
    *,
    review_id: str,
    data: AdminReviewModerationRequest,
    actor_id: str,
) -> AdminReviewItemResponse:
    review = _load_review_with_relations(db, review_id)
    cleaned_reason = data.reason.strip() if data.reason and data.reason.strip() else None

    if data.decision == "HIDE":
        if not cleaned_reason:
            raise ValidationAppError("A moderation reason is required when hiding a review.")
        review.status = ReviewStatus.HIDDEN
        review.hidden_reason = cleaned_reason
        audit_action = "review.hide"
    else:
        review.status = ReviewStatus.VISIBLE
        review.hidden_reason = None
        audit_action = "review.restore"

    record_audit(
        db,
        actor_id=actor_id,
        action=audit_action,
        entity_type="Review",
        entity_id=review.id,
        details={
            "sellerId": review.seller_id,
            "productId": review.product_id,
            "status": str(review.status),
            "reason": cleaned_reason,
        },
    )
    db.flush()
    recompute_on_seller_change(db, review.seller_id)
    db.flush()

    return to_admin_review_item(review)

"""Seller onboarding, shop profile editing, admin verification queue, and public directory."""

import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.cache import invalidate_public_cache
from app.core.crypto import decrypt_sensitive_dict, encrypt_sensitive_dict
from app.core.dates import EPOCH_UTC, coerce_utc, now_utc
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError, ValidationAppError
from app.core.slug import slugify
from app.db.base import new_id
from app.models.catalogue import Category, Product
from app.models.commerce import Order, OrderItem
from app.models.enums import (
    ItemStatus,
    PaymentStatus,
    ProductStatus,
    RankPeriod,
    ReviewStatus,
    Role,
    SellerStatus,
    UserStatus,
)
from app.models.seller import SellerDocument, SellerProfile
from app.models.trust import Review, SalesSummary, SellerBadge
from app.models.user import User
from app.providers.mail.types import Mailer
from app.providers.storage.local import LocalStorageAdapter
from app.providers.storage.types import StorageAdapter
from app.schemas.catalogue import CategoryResponse
from app.schemas.seller import (
    AdminSellerDecisionRequest,
    AdminSellerDocumentItem,
    AdminSellerDocumentUrlResponse,
    AdminSellerItem,
    PublicArtisanSummary,
    SellerApplicationRequest,
    SellerDocumentSummary,
    SellerPayoutAccountResponse,
    SellerPayoutMethodRequest,
    SellerPayoutMethodResponse,
    SellerProfileResponse,
    SellerShopUpdateRequest,
)
from app.services import admin_notifications as admin_notifications_service
from app.services import media_blobs as media_blobs_service
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email


def _unique_shop_slug(db: Session, shop_name: str, *, exclude_id: str | None = None) -> str:
    base = slugify(shop_name)
    candidate = base
    suffix = 2
    while True:
        stmt = sa.select(SellerProfile.id).where(SellerProfile.slug == candidate)
        if exclude_id is not None:
            stmt = stmt.where(SellerProfile.id != exclude_id)
        exists = db.execute(stmt).scalar_one_or_none()
        if exists is None:
            return candidate
        candidate = f"{base}-{suffix}"
        suffix += 1


def _load_active_categories(db: Session, category_ids: list[str]) -> list[Category]:
    unique_ids = list(dict.fromkeys(category_ids))
    rows = list(
        db.execute(
            sa.select(Category).where(
                Category.id.in_(unique_ids),
                Category.is_active.is_(True),
            )
        )
        .scalars()
        .all()
    )
    if len(rows) != len(unique_ids):
        raise ValidationAppError("One or more selected categories are invalid or inactive.")
    return rows


def _validate_private_doc_key(user_id: str, file_key: str) -> str:
    cleaned = file_key.strip().lstrip("/")
    expected_prefix = f"seller-docs/{user_id}/"
    if ".." in cleaned or not cleaned.startswith(expected_prefix):
        raise ForbiddenError(
            "Verification document does not belong to your account.",
            code="INVALID_DOCUMENT_KEY",
        )
    return cleaned


def _clean_optional_text(value: str | None, *, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    return cleaned[:max_len] if max_len is not None else cleaned


def to_seller_profile_response(seller: SellerProfile) -> SellerProfileResponse:
    return SellerProfileResponse(
        id=seller.id,
        user_id=seller.user_id,
        shop_name=seller.shop_name,
        slug=seller.slug,
        bio=seller.bio,
        city=seller.city,
        region=seller.region,
        profile_image_url=seller.profile_image_url,
        cover_image_url=seller.cover_image_url,
        contact_preference=seller.contact_preference,
        owner_full_name=seller.owner_full_name,
        contact_phone=seller.contact_phone,
        workshop_address=seller.workshop_address,
        national_id_number=seller.national_id_number,
        business_license_number=seller.business_license_number,
        years_experience=seller.years_experience,
        status=seller.status,
        status_reason=seller.status_reason,
        applied_at=seller.applied_at,
        approved_at=seller.approved_at,
        verified_at=seller.verified_at,
        categories=[CategoryResponse.model_validate(c) for c in seller.categories],
        document_count=len(seller.documents),
        documents=[
            SellerDocumentSummary(
                id=doc.id,
                kind=doc.kind,
                original_filename=doc.original_filename,
                created_at=doc.created_at,
            )
            for doc in seller.documents
        ],
    )


def to_admin_seller_item(seller: SellerProfile, storage: StorageAdapter) -> AdminSellerItem:
    return AdminSellerItem(
        id=seller.id,
        user_id=seller.user_id,
        applicant_name=seller.user.name,
        applicant_email=seller.user.email,
        shop_name=seller.shop_name,
        slug=seller.slug,
        bio=seller.bio,
        city=seller.city,
        region=seller.region,
        profile_image_url=seller.profile_image_url,
        contact_preference=seller.contact_preference,
        owner_full_name=seller.owner_full_name,
        contact_phone=seller.contact_phone,
        workshop_address=seller.workshop_address,
        national_id_number=seller.national_id_number,
        business_license_number=seller.business_license_number,
        years_experience=seller.years_experience,
        status=seller.status,
        status_reason=seller.status_reason,
        applied_at=seller.applied_at,
        approved_at=seller.approved_at,
        verified_at=seller.verified_at,
        categories=[CategoryResponse.model_validate(c) for c in seller.categories],
        documents=[
            AdminSellerDocumentItem(
                id=doc.id,
                kind=doc.kind,
                original_filename=doc.original_filename,
                signed_url=storage.create_signed_read_url(
                    file_key=doc.file_key, expires_seconds=300
                ),
                created_at=doc.created_at,
            )
            for doc in seller.documents
        ],
        payout_accounts_summary=list_seller_payout_accounts(seller),
    )


def get_seller_profile_for_user(db: Session, user_id: str) -> SellerProfile | None:
    stmt = (
        sa.select(SellerProfile)
        .options(
            selectinload(SellerProfile.categories),
            selectinload(SellerProfile.documents),
        )
        .where(SellerProfile.user_id == user_id)
    )
    return db.execute(stmt).scalar_one_or_none()


def submit_seller_application(
    db: Session,
    *,
    user: User,
    data: SellerApplicationRequest,
) -> SellerProfile:
    if user.role == Role.ADMIN:
        raise ValidationAppError("Admin accounts cannot submit seller applications.")

    categories = _load_active_categories(db, data.category_ids)
    validated_docs = [
        (
            doc.kind,
            _validate_private_doc_key(user.id, doc.file_key),
            _clean_optional_text(doc.original_filename, max_len=255),
        )
        for doc in data.documents
    ]

    existing = get_seller_profile_for_user(db, user.id)
    now = now_utc()

    if existing is not None:
        if existing.status == SellerStatus.APPROVED:
            raise ConflictError("Your seller shop is already approved.")
        if existing.status == SellerStatus.SUSPENDED:
            raise ForbiddenError("Your seller shop is currently suspended.")

        if existing.shop_name != data.shop_name:
            existing.slug = _unique_shop_slug(db, data.shop_name, exclude_id=existing.id)
        existing.shop_name = data.shop_name
        existing.city = data.city
        existing.region = _clean_optional_text(data.region, max_len=100)
        existing.bio = data.bio
        existing.contact_preference = _clean_optional_text(data.contact_preference, max_len=120)
        if "owner_full_name" in data.model_fields_set:
            existing.owner_full_name = _clean_optional_text(data.owner_full_name, max_len=160)
        if "contact_phone" in data.model_fields_set:
            existing.contact_phone = _clean_optional_text(data.contact_phone, max_len=32)
        if "workshop_address" in data.model_fields_set:
            existing.workshop_address = _clean_optional_text(data.workshop_address, max_len=255)
        if "national_id_number" in data.model_fields_set:
            existing.national_id_number = _clean_optional_text(data.national_id_number, max_len=64)
        if "business_license_number" in data.model_fields_set:
            existing.business_license_number = _clean_optional_text(
                data.business_license_number, max_len=64
            )
        if "years_experience" in data.model_fields_set:
            existing.years_experience = data.years_experience
        if "profile_image_url" in data.model_fields_set:
            existing.profile_image_url = _clean_optional_text(data.profile_image_url, max_len=512)
        existing.status = SellerStatus.PENDING
        existing.status_reason = None
        existing.applied_at = now
        existing.categories = categories

        if data.keep_document_ids is not None:
            keep_ids = set(data.keep_document_ids)
            if keep_ids:
                db.execute(
                    sa.delete(SellerDocument).where(
                        SellerDocument.seller_id == existing.id,
                        SellerDocument.id.not_in(keep_ids),
                    )
                )
                kept_count = int(
                    db.execute(
                        sa.select(sa.func.count(SellerDocument.id)).where(
                            SellerDocument.seller_id == existing.id
                        )
                    ).scalar_one()
                )
            else:
                db.execute(sa.delete(SellerDocument).where(SellerDocument.seller_id == existing.id))
                kept_count = 0
            for kind, file_key, original_filename in validated_docs:
                db.add(
                    SellerDocument(
                        seller_id=existing.id,
                        kind=kind,
                        file_key=file_key,
                        original_filename=original_filename,
                    )
                )
            if kept_count + len(validated_docs) == 0:
                raise ValidationAppError("Upload at least one verification document.")
        elif validated_docs:
            db.execute(sa.delete(SellerDocument).where(SellerDocument.seller_id == existing.id))
            for kind, file_key, original_filename in validated_docs:
                db.add(
                    SellerDocument(
                        seller_id=existing.id,
                        kind=kind,
                        file_key=file_key,
                        original_filename=original_filename,
                    )
                )
        elif not existing.documents:
            raise ValidationAppError("Upload at least one verification document.")

        db.flush()
        db.expire(existing, ["documents", "categories"])
        refreshed = get_seller_profile_for_user(db, user.id)
        assert refreshed is not None
        admin_notifications_service.create_admin_notification(
            db,
            kind="SELLER_APPLIED",
            severity="ACTION",
            title=f"Seller application resubmitted: {refreshed.shop_name}",
            message=(
                f"{user.name} ({user.email}) resubmitted seller verification "
                f"for {refreshed.shop_name}."
            ),
            href="/admin/sellers",
            actor_user_id=user.id,
            actor_label=f"{user.name} ({user.email})",
            entity_type="SellerProfile",
            entity_id=refreshed.id,
            details={"shopName": refreshed.shop_name, "resubmitted": True},
        )
        return refreshed

    if not validated_docs:
        raise ValidationAppError("Upload at least one verification document.")

    slug = _unique_shop_slug(db, data.shop_name)
    profile = SellerProfile(
        user_id=user.id,
        shop_name=data.shop_name,
        slug=slug,
        bio=data.bio,
        city=data.city,
        region=_clean_optional_text(data.region, max_len=100),
        profile_image_url=_clean_optional_text(data.profile_image_url, max_len=512),
        contact_preference=_clean_optional_text(data.contact_preference, max_len=120),
        owner_full_name=_clean_optional_text(data.owner_full_name, max_len=160),
        contact_phone=_clean_optional_text(data.contact_phone, max_len=32),
        workshop_address=_clean_optional_text(data.workshop_address, max_len=255),
        national_id_number=_clean_optional_text(data.national_id_number, max_len=64),
        business_license_number=_clean_optional_text(data.business_license_number, max_len=64),
        years_experience=data.years_experience,
        status=SellerStatus.PENDING,
        applied_at=now,
    )
    profile.categories = categories
    db.add(profile)
    db.flush()

    for kind, file_key, original_filename in validated_docs:
        db.add(
            SellerDocument(
                seller_id=profile.id,
                kind=kind,
                file_key=file_key,
                original_filename=original_filename,
            )
        )

    db.flush()
    db.expire(profile, ["documents", "categories"])
    created = get_seller_profile_for_user(db, user.id)
    assert created is not None
    admin_notifications_service.create_admin_notification(
        db,
        kind="SELLER_APPLIED",
        severity="ACTION",
        title=f"New seller application: {created.shop_name}",
        message=(
            f"{user.name} ({user.email}) applied to sell as {created.shop_name} in {created.city}."
        ),
        href="/admin/sellers",
        actor_user_id=user.id,
        actor_label=f"{user.name} ({user.email})",
        entity_type="SellerProfile",
        entity_id=created.id,
        details={"shopName": created.shop_name, "city": created.city, "resubmitted": False},
    )
    return created


def update_seller_shop(
    db: Session,
    *,
    user_id: str,
    data: SellerShopUpdateRequest,
) -> SellerProfile:
    seller = get_seller_profile_for_user(db, user_id)
    if seller is None:
        raise NotFoundError("Seller shop profile not found.")
    if seller.status == SellerStatus.SUSPENDED:
        raise ForbiddenError("Suspended shops cannot update public shop details.")

    if data.shop_name is not None:
        cleaned_name = data.shop_name.strip()
        if len(cleaned_name) < 2:
            raise ValidationAppError("Shop name must be at least 2 characters.")
        if cleaned_name != seller.shop_name and seller.approved_at is None:
            seller.slug = _unique_shop_slug(db, cleaned_name, exclude_id=seller.id)
        seller.shop_name = cleaned_name

    if data.city is not None:
        cleaned_city = data.city.strip()
        if len(cleaned_city) < 2:
            raise ValidationAppError("City must be at least 2 characters.")
        seller.city = cleaned_city

    if data.region is not None:
        seller.region = data.region.strip() or None

    if data.bio is not None:
        seller.bio = data.bio.strip() or None

    if data.contact_preference is not None:
        seller.contact_preference = data.contact_preference.strip() or None

    if data.profile_image_url is not None:
        seller.profile_image_url = data.profile_image_url.strip() or None

    if data.cover_image_url is not None:
        seller.cover_image_url = data.cover_image_url.strip() or None

    if "owner_full_name" in data.model_fields_set:
        seller.owner_full_name = _clean_optional_text(data.owner_full_name, max_len=160)

    if "contact_phone" in data.model_fields_set:
        seller.contact_phone = _clean_optional_text(data.contact_phone, max_len=32)

    if "workshop_address" in data.model_fields_set:
        seller.workshop_address = _clean_optional_text(data.workshop_address, max_len=255)

    if "years_experience" in data.model_fields_set:
        seller.years_experience = data.years_experience

    if data.category_ids is not None:
        seller.categories = _load_active_categories(db, data.category_ids)

    db.flush()
    invalidate_public_cache()
    updated = get_seller_profile_for_user(db, user_id)
    assert updated is not None
    return updated


def get_seller_for_admin(db: Session, seller_id: str) -> SellerProfile:
    stmt = (
        sa.select(SellerProfile)
        .options(
            joinedload(SellerProfile.user),
            selectinload(SellerProfile.categories),
            selectinload(SellerProfile.documents),
        )
        .where(SellerProfile.id == seller_id)
    )
    seller = db.execute(stmt).scalar_one_or_none()
    if seller is None:
        raise NotFoundError("Seller profile not found.")
    return seller


def list_sellers_for_admin(
    db: Session,
    *,
    status: SellerStatus | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[SellerProfile], int]:
    filters: list[sa.ColumnElement[bool]] = []
    if status is not None:
        filters.append(SellerProfile.status == status)
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            sa.or_(
                sa.func.lower(SellerProfile.shop_name).like(pattern),
                sa.func.lower(SellerProfile.slug).like(pattern),
                sa.func.lower(SellerProfile.city).like(pattern),
                sa.func.lower(User.name).like(pattern),
                sa.func.lower(User.email).like(pattern),
            )
        )

    total = int(
        db.execute(
            sa.select(sa.func.count(SellerProfile.id))
            .join(User, SellerProfile.user_id == User.id)
            .where(*filters)
        ).scalar_one()
    )
    stmt = (
        sa.select(SellerProfile)
        .join(User, SellerProfile.user_id == User.id)
        .options(
            joinedload(SellerProfile.user),
            selectinload(SellerProfile.categories),
            selectinload(SellerProfile.documents),
        )
        .where(*filters)
        .order_by(SellerProfile.applied_at.desc(), SellerProfile.id.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().unique().all())
    return rows, total


def decide_seller_application(
    db: Session,
    *,
    seller_id: str,
    data: AdminSellerDecisionRequest,
    actor_id: str,
    mailer: Mailer,
) -> SellerProfile:
    stmt = (
        sa.select(SellerProfile)
        .options(
            joinedload(SellerProfile.user),
            selectinload(SellerProfile.categories),
            selectinload(SellerProfile.documents),
        )
        .where(SellerProfile.id == seller_id)
    )
    seller = db.execute(stmt).scalar_one_or_none()
    if seller is None:
        raise NotFoundError("Seller profile not found.")

    previous_status = seller.status
    cleaned_reason = data.reason.strip() if data.reason else None

    if data.decision in {"REJECT", "NEEDS_INFO", "SUSPEND"} and not cleaned_reason:
        raise ValidationAppError(f"A reason is required when decision is {data.decision}.")

    now = now_utc()
    if data.decision == "APPROVE":
        seller.status = SellerStatus.APPROVED
        seller.status_reason = None
        if seller.approved_at is None:
            seller.approved_at = now
        seller.verified_at = now
        if seller.user.role == Role.CUSTOMER:
            seller.user.role = Role.SELLER
        audit_action = "seller.approve"

    elif data.decision == "NEEDS_INFO":
        if seller.status == SellerStatus.APPROVED:
            raise ValidationAppError("Cannot mark an already approved shop as NEEDS_INFO.")
        seller.status = SellerStatus.NEEDS_INFO
        seller.status_reason = cleaned_reason
        audit_action = "seller.needs_info"

    elif data.decision == "REJECT":
        if seller.status == SellerStatus.APPROVED:
            raise ValidationAppError("Use SUSPEND instead of REJECT for an approved shop.")
        seller.status = SellerStatus.REJECTED
        seller.status_reason = cleaned_reason
        audit_action = "seller.reject"

    elif data.decision == "SUSPEND":
        if seller.status != SellerStatus.APPROVED:
            raise ValidationAppError("Only APPROVED shops can be suspended.")
        seller.status = SellerStatus.SUSPENDED
        seller.status_reason = cleaned_reason
        # Pause published/pending products while shop is suspended
        db.execute(
            sa.update(Product)
            .where(
                Product.seller_id == seller.id,
                Product.deleted_at.is_(None),
                Product.status.in_([ProductStatus.PUBLISHED, ProductStatus.PENDING_REVIEW]),
            )
            .values(status=ProductStatus.PAUSED, status_reason="Shop suspended")
        )
        audit_action = "seller.suspend"

    elif data.decision == "REINSTATE":
        if seller.status != SellerStatus.SUSPENDED:
            raise ValidationAppError("Only SUSPENDED shops can be reinstated.")
        seller.status = SellerStatus.APPROVED
        seller.status_reason = None
        seller.verified_at = now
        if seller.user.role == Role.CUSTOMER:
            seller.user.role = Role.SELLER
        audit_action = "seller.reinstate"

    elif data.decision == "REVERIFY":
        if seller.status != SellerStatus.APPROVED:
            raise ValidationAppError("Only APPROVED shops can be re-verified.")
        seller.verified_at = now
        audit_action = "seller.reverify"
    else:
        raise ValidationAppError(f"Unsupported decision: {data.decision}")

    record_audit(
        db,
        actor_id=actor_id,
        action=audit_action,
        entity_type="SellerProfile",
        entity_id=seller.id,
        details={
            "previousStatus": previous_status.value,
            "newStatus": seller.status.value,
            "reason": cleaned_reason,
        },
    )
    enqueue_email(
        db,
        to_email=seller.user.email,
        subject=f"Seller shop application update: {seller.shop_name} ({seller.status.value})",
        template="seller.status_changed",
        body_text=(
            f"Hello {seller.user.name},\n\n"
            f"Your shop '{seller.shop_name}' status is now {seller.status.value}."
            + (f"\nNote: {cleaned_reason}\n" if cleaned_reason else "\n")
        ),
        payload={
            "sellerId": seller.id,
            "status": seller.status.value,
            "reason": cleaned_reason,
        },
    )
    db.flush()
    if data.decision in {"APPROVE", "SUSPEND", "REINSTATE"}:
        from app.services.rankings import recompute_on_seller_change

        recompute_on_seller_change(db, seller.id)
    invalidate_public_cache()
    return seller


def build_public_artisan_summaries(
    db: Session, sellers: list[SellerProfile]
) -> list[PublicArtisanSummary]:
    if not sellers:
        return []
    seller_ids = [s.id for s in sellers]
    min_reviews = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    new_days = int(settings_service.get_setting_value(db, "leaderboard.newArtisanDays"))
    min_orders = int(settings_service.get_setting_value(db, "leaderboard.minOrdersToRank"))
    cutoff = now_utc() - timedelta(days=new_days)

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
    rating_by_seller: dict[str, tuple[float | None, int]] = {}
    for sid, avg_val, count_val in rating_rows:
        cnt = int(count_val)
        avg_out = round(float(avg_val), 2) if (cnt >= min_reviews and avg_val is not None) else None
        rating_by_seller[str(sid)] = (avg_out, cnt)

    sales_rows = db.execute(
        sa.select(OrderItem.seller_id, sa.func.count(sa.distinct(OrderItem.order_id)))
        .join(Order, OrderItem.order_id == Order.id)
        .where(
            OrderItem.seller_id.in_(seller_ids),
            OrderItem.status == ItemStatus.DELIVERED,
            OrderItem.rank_excluded_at.is_(None),
            Order.payment_status == PaymentStatus.SUCCESS,
            (OrderItem.unit_price_minor * OrderItem.quantity) > OrderItem.refunded_minor,
        )
        .group_by(OrderItem.seller_id)
    ).all()
    sales_by_seller = {str(sid): int(cnt) for sid, cnt in sales_rows}

    badge_rows = list(
        db.execute(
            sa.select(SellerBadge).where(
                SellerBadge.seller_id.in_(seller_ids),
                SellerBadge.scope == "all",
            )
        )
        .scalars()
        .all()
    )
    badges_by_seller: dict[str, list[Any]] = {}
    for b in badge_rows:
        badges_by_seller.setdefault(b.seller_id, []).append(b.type)

    summary_rows = list(
        db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id.in_(seller_ids),
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.scope == "all",
            )
        )
        .scalars()
        .all()
    )
    rank_by_seller: dict[str, int | None] = {}
    for sr in summary_rows:
        if coerce_utc(sr.period_start) == EPOCH_UTC:
            rank_by_seller[sr.seller_id] = sr.rank

    result: list[PublicArtisanSummary] = []
    for row in sellers:
        rating_avg, rating_count = rating_by_seller.get(row.id, (None, 0))
        completed_sales = sales_by_seller.get(row.id, 0)
        approved_recent = row.approved_at is not None and coerce_utc(row.approved_at) >= cutoff
        is_new = approved_recent or completed_sales < min_orders
        result.append(
            PublicArtisanSummary(
                id=row.id,
                shop_name=row.shop_name,
                slug=row.slug,
                bio=row.bio,
                city=row.city,
                region=row.region,
                profile_image_url=row.profile_image_url,
                cover_image_url=row.cover_image_url,
                years_experience=row.years_experience,
                approved_at=row.approved_at,
                verified_at=row.verified_at,
                is_new_artisan=is_new,
                rank=rank_by_seller.get(row.id),
                completed_sales_count=completed_sales,
                rating_avg=rating_avg,
                rating_count=rating_count,
                badges=list(dict.fromkeys(badges_by_seller.get(row.id, []))),
                categories=[
                    CategoryResponse.model_validate(c) for c in row.categories if c.is_active
                ],
            )
        )
    return result


def list_public_artisans(
    db: Session,
    *,
    q: str | None = None,
    category_slug: str | None = None,
    city: str | None = None,
    region: str | None = None,
    limit: int = 24,
    offset: int = 0,
) -> list[PublicArtisanSummary]:
    stmt = (
        sa.select(SellerProfile)
        .join(User, SellerProfile.user_id == User.id)
        .options(selectinload(SellerProfile.categories))
        .where(
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    )
    if q:
        pattern = f"%{q.strip().lower()}%"
        stmt = stmt.where(
            sa.or_(
                sa.func.lower(SellerProfile.shop_name).like(pattern),
                sa.func.lower(sa.func.coalesce(SellerProfile.bio, "")).like(pattern),
            )
        )
    if city:
        stmt = stmt.where(sa.func.lower(SellerProfile.city) == city.strip().lower())
    if region and region.strip():
        stmt = stmt.where(sa.func.lower(SellerProfile.region) == region.strip().lower())
    if category_slug:
        stmt = stmt.join(SellerProfile.categories).where(Category.slug == category_slug.strip())

    stmt = (
        stmt.order_by(SellerProfile.approved_at.desc(), SellerProfile.id.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().unique().all())
    return build_public_artisan_summaries(db, rows)


def get_public_artisan_by_slug(db: Session, slug: str) -> SellerProfile:
    stmt = (
        sa.select(SellerProfile)
        .join(User, SellerProfile.user_id == User.id)
        .options(selectinload(SellerProfile.categories))
        .where(
            SellerProfile.slug == slug.strip(),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    )
    seller = db.execute(stmt).scalar_one_or_none()
    if seller is None:
        raise NotFoundError("Artisan shop not found.")
    return seller


_MAX_PAYOUT_ACCOUNTS = 10


def _mask_account_number(raw: str) -> str:
    cleaned = raw.strip()
    if len(cleaned) <= 4:
        return "****"
    return f"{'*' * (len(cleaned) - 4)}{cleaned[-4:]}"


def _normalize_payout_account_record(raw: dict[str, Any], index: int) -> dict[str, Any]:
    acct_id = str(raw.get("id") or f"acct-{index + 1}").strip()
    label_raw = raw.get("label")
    label = str(label_raw).strip() if isinstance(label_raw, str) and label_raw.strip() else None
    created_at_raw = raw.get("createdAt")
    return {
        "id": acct_id,
        "label": label,
        "method": str(raw.get("method", "")).strip(),
        "bankOrProvider": str(raw.get("bankOrProvider", "")).strip(),
        "accountName": str(raw.get("accountName", "")).strip(),
        "accountNumber": str(raw.get("accountNumber", "")).strip(),
        "isDefault": bool(raw.get("isDefault", False)),
        "createdAt": str(created_at_raw) if isinstance(created_at_raw, str) else None,
    }


def _read_payout_accounts(seller: SellerProfile) -> list[dict[str, Any]]:
    decrypted = decrypt_sensitive_dict(seller.payout_info)
    if not decrypted:
        return []

    raw_accounts = decrypted.get("accounts")
    accounts: list[dict[str, Any]] = []
    if isinstance(raw_accounts, list):
        for idx, item in enumerate(raw_accounts):
            if isinstance(item, dict) and str(item.get("accountNumber", "")).strip():
                accounts.append(_normalize_payout_account_record(item, idx))
    elif str(decrypted.get("accountNumber", "")).strip():
        # Legacy single-account payload support
        legacy = _normalize_payout_account_record(decrypted, 0)
        legacy["id"] = "primary"
        legacy["isDefault"] = True
        accounts.append(legacy)

    if accounts and not any(a["isDefault"] for a in accounts):
        accounts[0]["isDefault"] = True
    elif sum(1 for a in accounts if a["isDefault"]) > 1:
        seen_default = False
        for acct in accounts:
            if acct["isDefault"] and not seen_default:
                seen_default = True
            else:
                acct["isDefault"] = False
    return accounts


def _to_payout_account_response(raw: dict[str, Any]) -> SellerPayoutAccountResponse:
    acct_num = str(raw.get("accountNumber", ""))
    created_at: datetime | None = None
    created_raw = raw.get("createdAt")
    if isinstance(created_raw, str) and created_raw:
        try:
            created_at = datetime.fromisoformat(created_raw)
        except ValueError:
            created_at = None
    return SellerPayoutAccountResponse(
        id=str(raw["id"]),
        label=raw.get("label"),
        method=str(raw.get("method", "")),
        bank_or_provider=str(raw.get("bankOrProvider", "")),
        account_name=str(raw.get("accountName", "")),
        masked_account_number=_mask_account_number(acct_num) if acct_num else "****",
        is_default=bool(raw.get("isDefault", False)),
        created_at=created_at,
    )


def _save_payout_accounts(
    db: Session,
    *,
    seller: SellerProfile,
    accounts: list[dict[str, Any]],
    audit_action: str,
    audit_details: dict[str, Any],
) -> None:
    if not accounts:
        seller.payout_info = None
    else:
        if not any(a["isDefault"] for a in accounts):
            accounts[0]["isDefault"] = True
        seller.payout_info = encrypt_sensitive_dict({"accounts": accounts})

    record_audit(
        db,
        actor_id=seller.user_id,
        action=audit_action,
        entity_type="SellerProfile",
        entity_id=seller.id,
        details=audit_details,
    )
    db.flush()


def _validate_payout_fields(data: SellerPayoutMethodRequest) -> dict[str, Any]:
    method = data.method.strip()
    bank = data.bank_or_provider.strip()
    holder = data.account_name.strip()
    acct_num = data.account_number.strip()
    label = data.label.strip() if data.label and data.label.strip() else None
    if len(method) < 2 or len(bank) < 2 or len(holder) < 2 or len(acct_num) < 4:
        raise ValidationAppError("All payout account fields must meet minimum length requirements.")
    return {
        "label": label,
        "method": method,
        "bankOrProvider": bank,
        "accountName": holder,
        "accountNumber": acct_num,
    }


def get_seller_payout_method(seller: SellerProfile) -> SellerPayoutMethodResponse:
    accounts = _read_payout_accounts(seller)
    if not accounts:
        return SellerPayoutMethodResponse(configured=False, accounts=[])
    default_acct = next((a for a in accounts if a["isDefault"]), accounts[0])
    resp_accounts = [_to_payout_account_response(a) for a in accounts]
    acct_num = str(default_acct.get("accountNumber", ""))
    return SellerPayoutMethodResponse(
        configured=True,
        method=str(default_acct.get("method", "")),
        bank_or_provider=str(default_acct.get("bankOrProvider", "")),
        account_name=str(default_acct.get("accountName", "")),
        masked_account_number=_mask_account_number(acct_num) if acct_num else None,
        accounts=resp_accounts,
    )


def list_seller_payout_accounts(seller: SellerProfile) -> list[SellerPayoutAccountResponse]:
    return [_to_payout_account_response(a) for a in _read_payout_accounts(seller)]


def add_seller_payout_account(
    db: Session,
    *,
    seller: SellerProfile,
    data: SellerPayoutMethodRequest,
) -> SellerPayoutAccountResponse:
    accounts = _read_payout_accounts(seller)
    if len(accounts) >= _MAX_PAYOUT_ACCOUNTS:
        raise ValidationAppError(f"You can save at most {_MAX_PAYOUT_ACCOUNTS} payout accounts.")

    cleaned = _validate_payout_fields(data)
    for existing in accounts:
        if (
            existing["method"].lower() == cleaned["method"].lower()
            and existing["bankOrProvider"].lower() == cleaned["bankOrProvider"].lower()
            and existing["accountNumber"] == cleaned["accountNumber"]
        ):
            raise ConflictError("This payout account is already saved.")

    make_default = data.is_default or len(accounts) == 0
    if make_default:
        for acct in accounts:
            acct["isDefault"] = False

    new_record = {
        "id": new_id(),
        "label": cleaned["label"],
        "method": cleaned["method"],
        "bankOrProvider": cleaned["bankOrProvider"],
        "accountName": cleaned["accountName"],
        "accountNumber": cleaned["accountNumber"],
        "isDefault": make_default,
        "createdAt": now_utc().isoformat(),
    }
    accounts.append(new_record)

    _save_payout_accounts(
        db,
        seller=seller,
        accounts=accounts,
        audit_action="seller.payout_account_added",
        audit_details={
            "accountId": new_record["id"],
            "method": new_record["method"],
            "bankOrProvider": new_record["bankOrProvider"],
            "maskedAccountNumber": _mask_account_number(new_record["accountNumber"]),
            "isDefault": make_default,
        },
    )
    return _to_payout_account_response(new_record)


def set_default_seller_payout_account(
    db: Session,
    *,
    seller: SellerProfile,
    account_id: str,
) -> list[SellerPayoutAccountResponse]:
    accounts = _read_payout_accounts(seller)
    target = next((a for a in accounts if a["id"] == account_id), None)
    if target is None:
        raise NotFoundError("Payout account not found.")

    for acct in accounts:
        acct["isDefault"] = acct["id"] == account_id

    _save_payout_accounts(
        db,
        seller=seller,
        accounts=accounts,
        audit_action="seller.payout_account_default_set",
        audit_details={
            "accountId": account_id,
            "method": target["method"],
            "bankOrProvider": target["bankOrProvider"],
            "maskedAccountNumber": _mask_account_number(target["accountNumber"]),
        },
    )
    return [_to_payout_account_response(a) for a in accounts]


def delete_seller_payout_account(
    db: Session,
    *,
    seller: SellerProfile,
    account_id: str,
) -> list[SellerPayoutAccountResponse]:
    accounts = _read_payout_accounts(seller)
    target = next((a for a in accounts if a["id"] == account_id), None)
    if target is None:
        raise NotFoundError("Payout account not found.")

    remaining = [a for a in accounts if a["id"] != account_id]
    if remaining and target["isDefault"]:
        remaining[0]["isDefault"] = True

    _save_payout_accounts(
        db,
        seller=seller,
        accounts=remaining,
        audit_action="seller.payout_account_deleted",
        audit_details={
            "accountId": account_id,
            "method": target["method"],
            "bankOrProvider": target["bankOrProvider"],
            "maskedAccountNumber": _mask_account_number(target["accountNumber"]),
        },
    )
    return [_to_payout_account_response(a) for a in remaining]


def update_seller_payout_method(
    db: Session,
    *,
    seller: SellerProfile,
    data: SellerPayoutMethodRequest,
) -> SellerPayoutMethodResponse:
    cleaned = _validate_payout_fields(data)
    accounts = _read_payout_accounts(seller)

    if not accounts:
        accounts.append(
            {
                "id": new_id(),
                "label": cleaned["label"],
                "method": cleaned["method"],
                "bankOrProvider": cleaned["bankOrProvider"],
                "accountName": cleaned["accountName"],
                "accountNumber": cleaned["accountNumber"],
                "isDefault": True,
                "createdAt": now_utc().isoformat(),
            }
        )
    else:
        default_acct = next((a for a in accounts if a["isDefault"]), accounts[0])
        default_acct["method"] = cleaned["method"]
        default_acct["bankOrProvider"] = cleaned["bankOrProvider"]
        default_acct["accountName"] = cleaned["accountName"]
        default_acct["accountNumber"] = cleaned["accountNumber"]
        if cleaned["label"] is not None:
            default_acct["label"] = cleaned["label"]

    _save_payout_accounts(
        db,
        seller=seller,
        accounts=accounts,
        audit_action="seller.payout_method_updated",
        audit_details={
            "method": cleaned["method"],
            "bankOrProvider": cleaned["bankOrProvider"],
            "maskedAccountNumber": _mask_account_number(cleaned["accountNumber"]),
        },
    )
    return get_seller_payout_method(seller)


def get_seller_document_signed_url(
    db: Session,
    *,
    seller_id: str,
    doc_id: str,
    actor_id: str,
    storage: StorageAdapter,
    expires_seconds: int = 300,
) -> AdminSellerDocumentUrlResponse:
    doc = db.execute(
        sa.select(SellerDocument).where(
            SellerDocument.id == doc_id,
            SellerDocument.seller_id == seller_id,
        )
    ).scalar_one_or_none()
    if doc is None:
        raise NotFoundError("Verification document not found.")

    signed_url = storage.create_signed_read_url(
        file_key=doc.file_key, expires_seconds=expires_seconds
    )
    record_audit(
        db,
        actor_id=actor_id,
        action="seller_document.view",
        entity_type="SellerDocument",
        entity_id=doc.id,
        details={"sellerId": seller_id, "kind": doc.kind},
    )
    db.flush()
    return AdminSellerDocumentUrlResponse(
        id=doc.id,
        kind=doc.kind,
        signed_url=signed_url,
        expires_seconds=expires_seconds,
    )


def _safe_inline_filename(raw_name: str | None, fallback_ext: str = "") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", (raw_name or "").strip()).strip("._")
    if cleaned:
        return cleaned[:120]
    return f"verification-document{fallback_ext}"


def read_seller_document_content(
    db: Session,
    *,
    seller_id: str,
    doc_id: str,
    storage: StorageAdapter,
) -> tuple[bytes, str, str]:
    doc = db.execute(
        sa.select(SellerDocument).where(
            SellerDocument.id == doc_id,
            SellerDocument.seller_id == seller_id,
        )
    ).scalar_one_or_none()
    if doc is None:
        raise NotFoundError("Verification document not found.")

    suffix = Path(doc.file_key).suffix.lower()
    if isinstance(storage, LocalStorageAdapter):
        try:
            content, media_type = storage.read_private_file_by_key(file_key=doc.file_key)
        except NotFoundError:
            loaded = media_blobs_service.load_stored_blob(
                db, file_key=doc.file_key, bucket="private"
            )
            if loaded is None:
                raise
            content, media_type = loaded
    else:
        signed_url = storage.create_signed_read_url(file_key=doc.file_key, expires_seconds=120)
        try:
            resp = httpx.get(signed_url, follow_redirects=True, timeout=15.0)
        except httpx.HTTPError as exc:
            raise NotFoundError("Verification document could not be fetched from storage.") from exc
        if resp.status_code != 200 or not resp.content:
            raise NotFoundError("Verification document file was not found in storage.")
        content = resp.content
        media_type = (resp.headers.get("content-type") or "application/octet-stream").split(";")[0]

    filename = _safe_inline_filename(doc.original_filename, fallback_ext=suffix)
    return content, media_type, filename

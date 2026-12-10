"""Product CRUD, seller ownership enforcement, moderation, and public product queries."""

from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.cache import invalidate_public_cache
from app.core.dates import now_utc
from app.core.exceptions import (
    ForbiddenError,
    NotFoundError,
    ValidationAppError,
    assert_owns,
)
from app.core.geo import normalize_city_key
from app.core.money import (
    CURRENCY,
    compute_commission_minor,
    compute_listing_price_minor,
    ensure_positive_minor,
)
from app.core.slug import slugify
from app.models.catalogue import Category, Product, ProductImage
from app.models.commerce import DeliveryZone, Order, OrderItem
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
from app.providers.mail.types import Mailer
from app.schemas.catalogue import (
    AdminProductItem,
    AdminProductModerationRequest,
    ProductCreateRequest,
    ProductImageInput,
    ProductImageResponse,
    ProductSortOption,
    ProductUpdateRequest,
    PublicProductDetail,
    PublicProductSummary,
    SellerProductResponse,
)
from app.services import admin_notifications as admin_notifications_service
from app.services import settings as settings_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email


def _unique_product_slug(db: Session, title: str, *, exclude_id: str | None = None) -> str:
    base = slugify(title, fallback_prefix="product")
    candidate = base
    suffix = 2
    while True:
        stmt = sa.select(Product.id).where(Product.slug == candidate)
        if exclude_id is not None:
            stmt = stmt.where(Product.id != exclude_id)
        exists = db.execute(stmt).scalar_one_or_none()
        if exists is None:
            return candidate
        candidate = f"{base}-{suffix}"
        suffix += 1


def _require_active_category(db: Session, category_id: str) -> Category:
    cat = db.get(Category, category_id)
    if cat is None or not cat.is_active:
        raise ValidationAppError("Selected category does not exist or is inactive.")
    return cat


def _validate_images(
    db: Session, images: list[ProductImageInput], *, fallback_title: str
) -> list[tuple[str, str, int]]:
    max_images = int(settings_service.get_setting_value(db, "uploads.maxImagesPerProduct"))
    if len(images) > max_images:
        raise ValidationAppError(
            f"A product can have at most {max_images} images.", code="UPLOAD_REJECTED"
        )
    normalized: list[tuple[str, str, int]] = []
    for idx, img in enumerate(images):
        url = img.url.strip()
        alt = (img.alt or "").strip() or fallback_title
        position = img.position if img.position >= 0 else idx
        normalized.append((url, alt, idx if img.position == 0 and idx > 0 else position))
    normalized.sort(key=lambda item: item[2])
    return [(url, alt, idx) for idx, (url, alt, _) in enumerate(normalized)]


def _ordered_image_responses(product: Product) -> list[ProductImageResponse]:
    ordered = sorted(product.images, key=lambda i: i.position)
    return [ProductImageResponse.model_validate(img) for img in ordered]


def get_commission_bps(db: Session) -> int:
    raw = settings_service.get_setting_value(db, "fees.commissionBps")
    return max(0, int(raw)) if raw is not None else 0


def to_seller_product_response(
    product: Product,
    *,
    commission_bps: int = 0,
) -> SellerProductResponse:
    commission_minor = compute_commission_minor(product.price_minor, commission_bps)
    listing_price_minor = product.price_minor + commission_minor
    return SellerProductResponse(
        id=product.id,
        seller_id=product.seller_id,
        category_id=product.category_id,
        category_name=product.category.name,
        title=product.title,
        slug=product.slug,
        description=product.description,
        materials=product.materials,
        dimensions=product.dimensions,
        attributes=product.attributes,
        price_minor=product.price_minor,
        base_price_minor=product.price_minor,
        commission_bps=commission_bps,
        commission_minor=commission_minor,
        listing_price_minor=listing_price_minor,
        currency=product.currency,
        stock=product.stock,
        lead_time_days=product.lead_time_days,
        status=product.status,
        status_reason=product.status_reason,
        published_at=product.published_at,
        created_at=product.created_at,
        updated_at=product.updated_at,
        images=_ordered_image_responses(product),
    )


def to_admin_product_item(
    product: Product,
    *,
    commission_bps: int = 0,
) -> AdminProductItem:
    commission_minor = compute_commission_minor(product.price_minor, commission_bps)
    listing_price_minor = product.price_minor + commission_minor
    return AdminProductItem(
        id=product.id,
        seller_id=product.seller_id,
        seller_shop_name=product.seller.shop_name,
        seller_slug=product.seller.slug,
        seller_status=product.seller.status,
        category_id=product.category_id,
        category_name=product.category.name,
        title=product.title,
        slug=product.slug,
        description=product.description,
        materials=product.materials,
        dimensions=product.dimensions,
        attributes=product.attributes,
        price_minor=product.price_minor,
        base_price_minor=product.price_minor,
        commission_bps=commission_bps,
        commission_minor=commission_minor,
        listing_price_minor=listing_price_minor,
        currency=product.currency,
        stock=product.stock,
        lead_time_days=product.lead_time_days,
        status=product.status,
        status_reason=product.status_reason,
        published_at=product.published_at,
        created_at=product.created_at,
        updated_at=product.updated_at,
        images=_ordered_image_responses(product),
    )


def get_product_rating_map(
    db: Session, product_ids: list[str]
) -> dict[str, tuple[float | None, int]]:
    if not product_ids:
        return {}
    min_count = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
    rows = db.execute(
        sa.select(
            Review.product_id,
            sa.func.avg(Review.product_stars),
            sa.func.count(Review.id),
        )
        .where(
            Review.product_id.in_(product_ids),
            Review.status == ReviewStatus.VISIBLE,
        )
        .group_by(Review.product_id)
    ).all()
    out: dict[str, tuple[float | None, int]] = {}
    for pid, avg_val, count_val in rows:
        cnt = int(count_val)
        avg_out = round(float(avg_val), 2) if (cnt >= min_count and avg_val is not None) else None
        out[str(pid)] = (avg_out, cnt)
    return out


def to_public_product_summary(
    product: Product,
    *,
    commission_bps: int = 0,
    rating_stats: tuple[float | None, int] | None = None,
) -> PublicProductSummary:
    ordered_imgs = sorted(product.images, key=lambda i: i.position)
    primary = ordered_imgs[0] if ordered_imgs else None
    rating_avg, rating_count = rating_stats if rating_stats is not None else (None, 0)
    listing_price_minor = compute_listing_price_minor(product.price_minor, commission_bps)
    return PublicProductSummary(
        id=product.id,
        title=product.title,
        slug=product.slug,
        price_minor=listing_price_minor,
        currency=product.currency,
        stock=product.stock,
        lead_time_days=product.lead_time_days,
        category_id=product.category_id,
        category_name=product.category.name,
        category_slug=product.category.slug,
        seller_id=product.seller_id,
        seller_shop_name=product.seller.shop_name,
        seller_slug=product.seller.slug,
        seller_city=product.seller.city,
        primary_image_url=primary.url if primary else None,
        primary_image_alt=primary.alt if primary else None,
        rating_avg=rating_avg,
        rating_count=rating_count,
        published_at=product.published_at,
    )


def to_public_product_detail(
    db: Session,
    product: Product,
) -> PublicProductDetail:
    rating_map = get_product_rating_map(db, [product.id])
    commission_bps = get_commission_bps(db)
    summary = to_public_product_summary(
        product,
        commission_bps=commission_bps,
        rating_stats=rating_map.get(product.id),
    )
    delivery_mode = str(settings_service.get_setting_value(db, "delivery.mode"))
    active_zones = list(
        db.execute(sa.select(DeliveryZone).where(DeliveryZone.is_active.is_(True))).scalars().all()
    )
    cities = sorted({city for zone in active_zones for city in zone.cities})
    return PublicProductDetail(
        **summary.model_dump(),
        description=product.description,
        materials=product.materials,
        dimensions=product.dimensions,
        attributes=product.attributes,
        images=_ordered_image_responses(product),
        delivery_mode=delivery_mode,
        service_cities=cities,
    )


def _load_seller_product(db: Session, product_id: str, seller_id: str) -> Product:
    stmt = (
        sa.select(Product)
        .options(
            joinedload(Product.category),
            selectinload(Product.images),
        )
        .where(Product.id == product_id, Product.deleted_at.is_(None))
    )
    product = db.execute(stmt).scalar_one_or_none()
    if product is None:
        raise NotFoundError("Product not found.")
    assert_owns(product.seller_id, seller_id, "product")
    return product


def list_seller_products(db: Session, seller_id: str) -> list[Product]:
    stmt = (
        sa.select(Product)
        .options(joinedload(Product.category), selectinload(Product.images))
        .where(Product.seller_id == seller_id, Product.deleted_at.is_(None))
        .order_by(Product.created_at.desc(), Product.id.asc())
    )
    return list(db.execute(stmt).scalars().unique().all())


def get_seller_product(db: Session, *, product_id: str, seller_id: str) -> Product:
    return _load_seller_product(db, product_id, seller_id)


def _resolve_publish_status(db: Session, seller: SellerProfile) -> tuple[ProductStatus, bool]:
    if seller.status != SellerStatus.APPROVED:
        raise ForbiddenError(
            "Only approved sellers can publish products.",
            code="SELLER_NOT_APPROVED",
        )
    requires_review = bool(
        settings_service.get_setting_value(db, "moderation.productsRequireReview")
    )
    if requires_review:
        return ProductStatus.PENDING_REVIEW, False
    return ProductStatus.PUBLISHED, True


def create_seller_product(
    db: Session,
    *,
    seller: SellerProfile,
    data: ProductCreateRequest,
) -> Product:
    if seller.status != SellerStatus.APPROVED:
        raise ForbiddenError(
            "Only approved sellers can create products.",
            code="SELLER_NOT_APPROVED",
        )

    _require_active_category(db, data.category_id)
    price_minor = ensure_positive_minor(data.price_minor, "price_minor")
    if data.stock < 0:
        raise ValidationAppError("Stock cannot be negative.")

    validated_images = _validate_images(db, data.images, fallback_title=data.title)

    if data.submit_for_publish:
        if len(validated_images) == 0:
            raise ValidationAppError("Add at least one product image before publishing.")
        target_status, set_published_at = _resolve_publish_status(db, seller)
    else:
        target_status, set_published_at = ProductStatus.DRAFT, False

    slug = _unique_product_slug(db, data.title)
    now = now_utc()
    product = Product(
        seller_id=seller.id,
        category_id=data.category_id,
        title=data.title,
        slug=slug,
        description=data.description,
        materials=data.materials.strip() if data.materials else None,
        dimensions=data.dimensions.strip() if data.dimensions else None,
        attributes=data.attributes,
        price_minor=price_minor,
        currency=CURRENCY,
        stock=data.stock,
        lead_time_days=data.lead_time_days,
        status=target_status,
        published_at=now if set_published_at else None,
    )
    db.add(product)
    db.flush()

    for url, alt, pos in validated_images:
        db.add(ProductImage(product_id=product.id, url=url, alt=alt, position=pos))

    db.flush()
    db.expire(product, ["images"])
    invalidate_public_cache()
    if data.submit_for_publish:
        admin_notifications_service.create_admin_notification(
            db,
            kind="PRODUCT_SUBMITTED",
            severity="ACTION" if target_status == ProductStatus.PENDING_REVIEW else "INFO",
            title=f"Product submitted: {product.title}",
            message=f"{seller.shop_name} submitted '{product.title}' ({target_status.value}).",
            href="/admin/products",
            actor_user_id=seller.user_id,
            actor_label=seller.shop_name,
            entity_type="Product",
            entity_id=product.id,
            details={"status": target_status.value, "sellerId": seller.id},
        )
    return _load_seller_product(db, product.id, seller.id)


def update_seller_product(
    db: Session,
    *,
    product_id: str,
    seller: SellerProfile,
    data: ProductUpdateRequest,
) -> Product:
    product = _load_seller_product(db, product_id, seller.id)
    if seller.status != SellerStatus.APPROVED:
        raise ForbiddenError(
            "Your shop must be approved to edit products.",
            code="SELLER_NOT_APPROVED",
        )

    if data.title is not None:
        cleaned_title = data.title.strip()
        if len(cleaned_title) < 2:
            raise ValidationAppError("Title must be at least 2 characters.")
        if cleaned_title != product.title and product.published_at is None:
            product.slug = _unique_product_slug(db, cleaned_title, exclude_id=product.id)
        product.title = cleaned_title

    if data.category_id is not None:
        _require_active_category(db, data.category_id)
        product.category_id = data.category_id

    if data.description is not None:
        cleaned_desc = data.description.strip()
        if len(cleaned_desc) < 10:
            raise ValidationAppError("Description must be at least 10 characters.")
        product.description = cleaned_desc

    if data.materials is not None:
        product.materials = data.materials.strip() or None

    if data.dimensions is not None:
        product.dimensions = data.dimensions.strip() or None

    if data.attributes is not None:
        product.attributes = data.attributes

    if data.price_minor is not None:
        product.price_minor = ensure_positive_minor(data.price_minor, "price_minor")

    if data.stock is not None:
        if data.stock < 0:
            raise ValidationAppError("Stock cannot be negative.")
        product.stock = data.stock

    if data.clear_lead_time:
        product.lead_time_days = None
    elif data.lead_time_days is not None:
        product.lead_time_days = data.lead_time_days

    if data.images is not None:
        validated_images = _validate_images(db, data.images, fallback_title=product.title)
        if product.status == ProductStatus.PUBLISHED and len(validated_images) == 0:
            raise ValidationAppError("Published products must retain at least one image.")
        db.execute(sa.delete(ProductImage).where(ProductImage.product_id == product.id))
        db.flush()
        for url, alt, pos in validated_images:
            db.add(ProductImage(product_id=product.id, url=url, alt=alt, position=pos))

    if product.status == ProductStatus.REJECTED:
        product.status = ProductStatus.DRAFT
        product.status_reason = None

    db.flush()
    if data.images is not None:
        db.expire(product, ["images"])
    invalidate_public_cache()
    return _load_seller_product(db, product.id, seller.id)


def publish_seller_product(db: Session, *, product_id: str, seller: SellerProfile) -> Product:
    product = _load_seller_product(db, product_id, seller.id)
    if product.price_minor <= 0:
        raise ValidationAppError("Product price must be greater than ETB 0 before publishing.")
    if len(product.images) == 0:
        raise ValidationAppError("Add at least one product image before publishing.")
    _require_active_category(db, product.category_id)

    if product.status == ProductStatus.PUBLISHED:
        if seller.status != SellerStatus.APPROVED:
            raise ForbiddenError(
                "Only approved sellers can publish products.",
                code="SELLER_NOT_APPROVED",
            )
        if product.published_at is None:
            product.published_at = now_utc()
            db.flush()
        invalidate_public_cache()
        return _load_seller_product(db, product.id, seller.id)

    target_status, set_published = _resolve_publish_status(db, seller)
    product.status = target_status
    product.status_reason = None
    if set_published and product.published_at is None:
        product.published_at = now_utc()
    db.flush()
    invalidate_public_cache()
    admin_notifications_service.create_admin_notification(
        db,
        kind="PRODUCT_SUBMITTED",
        severity="ACTION" if target_status == ProductStatus.PENDING_REVIEW else "INFO",
        title=f"Product submitted: {product.title}",
        message=f"{seller.shop_name} submitted '{product.title}' ({target_status.value}).",
        href="/admin/products",
        actor_user_id=seller.user_id,
        actor_label=seller.shop_name,
        entity_type="Product",
        entity_id=product.id,
        details={"status": target_status.value, "sellerId": seller.id},
    )
    return _load_seller_product(db, product.id, seller.id)


def pause_seller_product(db: Session, *, product_id: str, seller_id: str) -> Product:
    product = _load_seller_product(db, product_id, seller_id)
    if product.status != ProductStatus.PUBLISHED:
        raise ValidationAppError("Only published products can be paused.")
    product.status = ProductStatus.PAUSED
    db.flush()
    invalidate_public_cache()
    return _load_seller_product(db, product.id, seller_id)


def resume_seller_product(db: Session, *, product_id: str, seller: SellerProfile) -> Product:
    product = _load_seller_product(db, product_id, seller.id)
    if seller.status != SellerStatus.APPROVED:
        raise ForbiddenError(
            "Only approved sellers can resume products.",
            code="SELLER_NOT_APPROVED",
        )
    if product.status != ProductStatus.PAUSED:
        raise ValidationAppError("Only paused products can be resumed.")
    if product.price_minor <= 0:
        raise ValidationAppError("Product price must be greater than ETB 0 before resuming.")
    if len(product.images) == 0:
        raise ValidationAppError("Add at least one product image before resuming.")
    _require_active_category(db, product.category_id)

    if product.published_at is not None and not product.status_reason:
        product.status = ProductStatus.PUBLISHED
    else:
        target_status, set_published = _resolve_publish_status(db, seller)
        product.status = target_status
        product.status_reason = None
        if set_published and product.published_at is None:
            product.published_at = now_utc()

    db.flush()
    invalidate_public_cache()
    return _load_seller_product(db, product.id, seller.id)


def delete_seller_product(db: Session, *, product_id: str, seller_id: str) -> None:
    product = _load_seller_product(db, product_id, seller_id)
    product.deleted_at = now_utc()
    product.status = ProductStatus.PAUSED
    db.flush()
    invalidate_public_cache()


def list_products_for_admin(
    db: Session,
    *,
    status: ProductStatus | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[Product], int]:
    filters: list[sa.ColumnElement[bool]] = [Product.deleted_at.is_(None)]
    if status is not None:
        filters.append(Product.status == status)
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            sa.or_(
                sa.func.lower(Product.title).like(pattern),
                sa.func.lower(Product.description).like(pattern),
                sa.func.lower(Product.slug).like(pattern),
                sa.func.lower(SellerProfile.shop_name).like(pattern),
                sa.func.lower(Category.name).like(pattern),
            )
        )

    total = int(
        db.execute(
            sa.select(sa.func.count(Product.id))
            .join(SellerProfile, Product.seller_id == SellerProfile.id)
            .join(Category, Product.category_id == Category.id)
            .where(*filters)
        ).scalar_one()
    )
    stmt = (
        sa.select(Product)
        .join(SellerProfile, Product.seller_id == SellerProfile.id)
        .join(Category, Product.category_id == Category.id)
        .options(
            joinedload(Product.category),
            joinedload(Product.seller),
            selectinload(Product.images),
        )
        .where(*filters)
        .order_by(Product.created_at.desc(), Product.id.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().unique().all())
    return rows, total


def moderate_product(
    db: Session,
    *,
    product_id: str,
    data: AdminProductModerationRequest,
    actor_id: str,
    mailer: Mailer,
) -> Product:
    stmt = (
        sa.select(Product)
        .options(
            joinedload(Product.category),
            joinedload(Product.seller).joinedload(SellerProfile.user),
            selectinload(Product.images),
        )
        .where(Product.id == product_id, Product.deleted_at.is_(None))
    )
    product = db.execute(stmt).scalar_one_or_none()
    if product is None:
        raise NotFoundError("Product not found.")

    previous_status = product.status
    cleaned_reason = data.reason.strip() if data.reason else None

    if data.decision in {"REJECT", "PAUSE"} and not cleaned_reason:
        raise ValidationAppError(f"A moderation reason is required for {data.decision}.")

    if data.decision == "APPROVE":
        if product.seller.status != SellerStatus.APPROVED:
            raise ValidationAppError("Cannot publish a product belonging to an unapproved shop.")
        product.status = ProductStatus.PUBLISHED
        product.status_reason = None
        if product.published_at is None:
            product.published_at = now_utc()
        audit_action = "product.approve"
    elif data.decision == "REJECT":
        product.status = ProductStatus.REJECTED
        product.status_reason = cleaned_reason
        audit_action = "product.reject"
    elif data.decision == "PAUSE":
        product.status = ProductStatus.PAUSED
        product.status_reason = cleaned_reason
        audit_action = "product.pause"
    else:
        raise ValidationAppError(f"Unsupported moderation decision: {data.decision}")

    record_audit(
        db,
        actor_id=actor_id,
        action=audit_action,
        entity_type="Product",
        entity_id=product.id,
        details={
            "previousStatus": previous_status.value,
            "newStatus": product.status.value,
            "reason": cleaned_reason,
            "sellerId": product.seller_id,
        },
    )
    enqueue_email(
        db,
        to_email=product.seller.user.email,
        subject=f"Product moderation update: {product.title} ({product.status.value})",
        template="product.moderated",
        body_text=(
            f"Hello {product.seller.user.name},\n\n"
            f"Your product '{product.title}' is now {product.status.value}."
            + (f"\nReason: {cleaned_reason}\n" if cleaned_reason else "\n")
        ),
        payload={
            "productId": product.id,
            "status": product.status.value,
            "reason": cleaned_reason,
        },
    )
    db.flush()
    invalidate_public_cache()
    return product


def list_public_products(
    db: Session,
    *,
    q: str | None = None,
    category_slug: str | None = None,
    city: str | None = None,
    region: str | None = None,
    min_price_minor: int | None = None,
    max_price_minor: int | None = None,
    in_stock: bool | None = None,
    seller_id: str | None = None,
    sort: ProductSortOption = "newest",
    limit: int = 24,
    offset: int = 0,
) -> tuple[list[Product], int]:
    base_stmt = (
        sa.select(Product)
        .join(SellerProfile, Product.seller_id == SellerProfile.id)
        .join(User, SellerProfile.user_id == User.id)
        .join(Category, Product.category_id == Category.id)
        .where(
            Product.status == ProductStatus.PUBLISHED,
            Product.deleted_at.is_(None),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
            Category.is_active.is_(True),
        )
    )
    if q and q.strip():
        clean_q = q.strip()
        pattern = f"%{clean_q.lower()}%"
        is_pg = db.get_bind().dialect.name == "postgresql"
        if is_pg:
            base_stmt = base_stmt.where(
                sa.or_(
                    sa.text(
                        "products.search_vector @@ plainto_tsquery('simple', :ts_q)"
                    ).bindparams(ts_q=clean_q),
                    sa.text("word_similarity(:trgm_q, products.title) > 0.35").bindparams(
                        trgm_q=clean_q
                    ),
                    sa.func.lower(Product.title).like(pattern),
                    sa.func.lower(SellerProfile.shop_name).like(pattern),
                )
            )
        else:
            base_stmt = base_stmt.where(
                sa.or_(
                    sa.func.lower(Product.title).like(pattern),
                    sa.func.lower(Product.description).like(pattern),
                    sa.func.lower(sa.func.coalesce(Product.materials, "")).like(pattern),
                    sa.func.lower(SellerProfile.shop_name).like(pattern),
                )
            )
    if category_slug:
        base_stmt = base_stmt.where(Category.slug == category_slug.strip())
    if city and city.strip():
        target_city_key = normalize_city_key(city)
        base_stmt = base_stmt.where(
            sa.or_(
                sa.func.lower(SellerProfile.city) == city.strip().lower(),
                sa.func.lower(SellerProfile.city) == target_city_key.replace("-", " "),
                sa.func.lower(SellerProfile.city) == target_city_key,
            )
        )
    if region and region.strip():
        base_stmt = base_stmt.where(sa.func.lower(SellerProfile.region) == region.strip().lower())
    commission_bps = get_commission_bps(db)
    if min_price_minor is not None or max_price_minor is not None:
        if commission_bps > 0:
            listing_price_expr = Product.price_minor + sa.cast(
                (Product.price_minor * commission_bps + 5000) / 10000, sa.BigInteger
            )
            if min_price_minor is not None:
                base_stmt = base_stmt.where(listing_price_expr >= min_price_minor)
            if max_price_minor is not None:
                base_stmt = base_stmt.where(listing_price_expr <= max_price_minor)
        else:
            if min_price_minor is not None:
                base_stmt = base_stmt.where(Product.price_minor >= min_price_minor)
            if max_price_minor is not None:
                base_stmt = base_stmt.where(Product.price_minor <= max_price_minor)
    if in_stock is True:
        base_stmt = base_stmt.where(Product.stock > 0)
    if seller_id:
        base_stmt = base_stmt.where(Product.seller_id == seller_id)

    sort_stmt = base_stmt
    order_clauses: tuple[sa.ColumnElement[Any], ...]
    if sort in ("price_asc", "priceAsc"):
        order_clauses = (Product.price_minor.asc(), Product.id.asc())
    elif sort in ("price_desc", "priceDesc"):
        order_clauses = (Product.price_minor.desc(), Product.id.asc())
    elif sort == "title_asc":
        order_clauses = (sa.func.lower(Product.title).asc(), Product.id.asc())
    elif sort in ("top_rated", "topRated"):
        min_reviews = int(settings_service.get_setting_value(db, "reviews.minCountToShowRating"))
        rating_subq = (
            sa.select(
                Review.product_id.label("r_product_id"),
                sa.case(
                    (
                        sa.func.count(Review.id) >= min_reviews,
                        sa.func.avg(Review.product_stars),
                    ),
                    else_=-1.0,
                ).label("qual_avg"),
                sa.func.count(Review.id).label("r_cnt"),
            )
            .where(Review.status == ReviewStatus.VISIBLE)
            .group_by(Review.product_id)
            .subquery()
        )
        sort_stmt = sort_stmt.outerjoin(rating_subq, Product.id == rating_subq.c.r_product_id)
        order_clauses = (
            sa.func.coalesce(rating_subq.c.qual_avg, -1.0).desc(),
            sa.func.coalesce(rating_subq.c.r_cnt, 0).desc(),
            Product.published_at.desc(),
            Product.id.asc(),
        )
    elif sort in ("best_selling", "bestSelling"):
        net_expr = (
            OrderItem.unit_price_minor * OrderItem.quantity
            - OrderItem.refunded_minor
            - OrderItem.platform_fee_minor
        )
        sales_subq = (
            sa.select(
                OrderItem.product_id.label("s_product_id"),
                sa.func.coalesce(
                    sa.func.sum(net_expr),
                    0,
                ).label("net_sales_minor"),
            )
            .join(Order, OrderItem.order_id == Order.id)
            .where(
                OrderItem.status == ItemStatus.DELIVERED,
                OrderItem.rank_excluded_at.is_(None),
                Order.payment_status == PaymentStatus.SUCCESS,
                net_expr > 0,
            )
            .group_by(OrderItem.product_id)
            .subquery()
        )
        sort_stmt = sort_stmt.outerjoin(sales_subq, Product.id == sales_subq.c.s_product_id)
        order_clauses = (
            sa.func.coalesce(sales_subq.c.net_sales_minor, 0).desc(),
            Product.published_at.desc(),
            Product.id.asc(),
        )
    else:
        order_clauses = (
            sa.func.coalesce(Product.published_at, Product.created_at).desc(),
            Product.id.asc(),
        )

    stmt = (
        sort_stmt.options(
            joinedload(Product.category),
            joinedload(Product.seller),
            selectinload(Product.images),
        )
        .order_by(*order_clauses)
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().unique().all())
    if offset == 0 and len(rows) < limit:
        total = len(rows)
    else:
        count_stmt = sa.select(sa.func.count()).select_from(base_stmt.subquery())
        total = int(db.execute(count_stmt).scalar_one())
    return rows, total


def list_available_seller_cities(db: Session) -> list[str]:
    rows = db.execute(
        sa.select(SellerProfile.city)
        .distinct()
        .join(User, SellerProfile.user_id == User.id)
        .where(
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
        .order_by(SellerProfile.city.asc())
    ).scalars()
    return [str(city) for city in rows if city]


def get_public_product_by_slug(db: Session, slug: str) -> Product:
    stmt = (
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
            Product.slug == slug.strip(),
            Product.status == ProductStatus.PUBLISHED,
            Product.deleted_at.is_(None),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
            Category.is_active.is_(True),
        )
    )
    product = db.execute(stmt).scalar_one_or_none()
    if product is None:
        raise NotFoundError("Product not found.")
    return product

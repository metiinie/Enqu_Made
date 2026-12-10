"""Immediate Admin notifications & live shopping cart monitoring."""

from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.dates import now_utc
from app.core.exceptions import NotFoundError
from app.core.money import add_minor, compute_listing_price_minor, etb, multiply_minor
from app.models.catalogue import Product
from app.models.commerce import Cart, CartItem
from app.models.enums import Role, UserStatus
from app.models.platform import AdminNotification
from app.models.seller import SellerProfile
from app.models.user import User
from app.services import settings as settings_service
from app.services.emails import enqueue_email


def create_admin_notification(
    db: Session,
    *,
    kind: str,
    title: str,
    message: str,
    severity: str = "INFO",
    href: str | None = None,
    actor_user_id: str | None = None,
    actor_label: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    details: dict[str, Any] | None = None,
) -> AdminNotification:
    """Persist an immediate notification for the Admin notification hub."""
    notif = AdminNotification(
        kind=kind[:64],
        severity=severity[:16],
        title=title[:200],
        message=message,
        href=href[:255] if href else None,
        actor_user_id=actor_user_id,
        actor_label=actor_label[:160] if actor_label else None,
        entity_type=entity_type[:80] if entity_type else None,
        entity_id=entity_id[:64] if entity_id else None,
        details=details,
        is_read=False,
    )
    db.add(notif)
    db.flush()
    return notif


def notify_cart_product_added(
    db: Session,
    *,
    product: Product,
    added_quantity: int,
    new_cart_quantity: int,
    unit_price_minor: int,
    buyer: User | None = None,
    source: str = "CART_ADD",
) -> AdminNotification | None:
    """Create an immediate admin alert whenever a shopper adds/increases an item in cart."""
    if added_quantity <= 0:
        return None

    shop_name = product.seller.shop_name if product.seller is not None else "Artisan Shop"
    actor_label = f"{buyer.name} ({buyer.email})" if buyer is not None else "Guest shopper"
    line_total_minor = multiply_minor(unit_price_minor, new_cart_quantity)
    title = f"Added to cart: {product.title}"
    message = (
        f"{actor_label} added {added_quantity}x {product.title} from {shop_name} "
        f"({etb(unit_price_minor)} each · cart qty {new_cart_quantity}, "
        f"line {etb(line_total_minor)})."
    )

    notif = create_admin_notification(
        db,
        kind="CART_ADDED",
        severity="ACTION",
        title=title,
        message=message,
        href="/admin/carts",
        actor_user_id=buyer.id if buyer is not None else None,
        actor_label=actor_label,
        entity_type="Product",
        entity_id=product.id,
        details={
            "productId": product.id,
            "productSlug": product.slug,
            "productTitle": product.title,
            "sellerId": product.seller_id,
            "sellerShopName": shop_name,
            "addedQuantity": added_quantity,
            "newCartQuantity": new_cart_quantity,
            "unitPriceMinor": unit_price_minor,
            "lineTotalMinor": line_total_minor,
            "buyerUserId": buyer.id if buyer is not None else None,
            "buyerName": buyer.name if buyer is not None else "Guest shopper",
            "buyerEmail": buyer.email if buyer is not None else None,
            "source": source,
        },
    )

    if bool(settings_service.get_setting_value(db, "notifications.adminCartEmailEnabled")):
        admin_emails = list(
            db.execute(
                sa.select(User.email).where(
                    User.role == Role.ADMIN,
                    User.status == UserStatus.ACTIVE,
                )
            )
            .scalars()
            .all()
        )
        for admin_email in admin_emails:
            enqueue_email(
                db,
                to_email=admin_email,
                subject=f"[Enku Made] Cart alert: {product.title}",
                template="admin.cart_added",
                body_text=message,
                payload={"notificationId": notif.id, "productId": product.id},
            )

    return notif


def list_admin_notifications(
    db: Session,
    *,
    kind: str | None = None,
    unread_only: bool = False,
    limit: int = 30,
    offset: int = 0,
) -> tuple[list[AdminNotification], int, int]:
    filters: list[sa.ColumnElement[bool]] = []
    if kind and kind.strip():
        filters.append(AdminNotification.kind == kind.strip().upper())
    if unread_only:
        filters.append(AdminNotification.is_read.is_(False))

    total = int(
        db.execute(sa.select(sa.func.count(AdminNotification.id)).where(*filters)).scalar_one()
    )
    unread_count = int(
        db.execute(
            sa.select(sa.func.count(AdminNotification.id)).where(
                AdminNotification.is_read.is_(False)
            )
        ).scalar_one()
    )
    stmt = (
        sa.select(AdminNotification)
        .where(*filters)
        .order_by(AdminNotification.created_at.desc(), AdminNotification.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().all())
    return rows, total, unread_count


def mark_notification_read(db: Session, *, notification_id: str) -> AdminNotification:
    row = db.get(AdminNotification, notification_id)
    if row is None:
        raise NotFoundError("Notification not found.")
    if not row.is_read:
        row.is_read = True
        row.read_at = now_utc()
        db.flush()
    return row


def mark_all_notifications_read(db: Session) -> int:
    unread_count = int(
        db.execute(
            sa.select(sa.func.count(AdminNotification.id)).where(
                AdminNotification.is_read.is_(False)
            )
        ).scalar_one()
    )
    if unread_count == 0:
        return 0
    now = now_utc()
    db.execute(
        sa.update(AdminNotification)
        .where(AdminNotification.is_read.is_(False))
        .values(is_read=True, read_at=now)
    )
    db.flush()
    return unread_count


def list_admin_active_carts(
    db: Session,
    *,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    """Return active non-empty customer shopping carts for Admin monitoring."""
    active_cart_ids_subq = sa.select(CartItem.cart_id).distinct()
    filters: list[sa.ColumnElement[bool]] = [Cart.id.in_(active_cart_ids_subq)]
    if q and q.strip():
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            sa.or_(
                sa.func.lower(User.name).like(pattern),
                sa.func.lower(User.email).like(pattern),
            )
        )

    total = int(
        db.execute(
            sa.select(sa.func.count(Cart.id)).join(User, Cart.user_id == User.id).where(*filters)
        ).scalar_one()
    )
    stmt = (
        sa.select(Cart)
        .join(User, Cart.user_id == User.id)
        .options(
            joinedload(Cart.user),
            selectinload(Cart.items)
            .joinedload(CartItem.product)
            .options(
                joinedload(Product.seller).joinedload(SellerProfile.user),
                selectinload(Product.images),
            ),
        )
        .where(*filters)
        .order_by(Cart.updated_at.desc(), Cart.id.asc())
        .limit(limit)
        .offset(offset)
    )
    carts = list(db.execute(stmt).scalars().unique().all())

    raw_bps = settings_service.get_setting_value(db, "fees.commissionBps")
    commission_bps = max(0, int(raw_bps)) if raw_bps is not None else 0

    out: list[dict[str, Any]] = []
    for cart in carts:
        line_items: list[dict[str, Any]] = []
        subtotal = 0
        total_units = 0
        for ci in cart.items:
            prod = ci.product
            if prod is None:
                continue
            unit_price = compute_listing_price_minor(prod.price_minor, commission_bps)
            line_total = multiply_minor(unit_price, ci.quantity)
            subtotal = add_minor(subtotal, line_total)
            total_units += ci.quantity
            ordered_imgs = sorted(prod.images, key=lambda img: img.position)
            line_items.append(
                {
                    "product_id": prod.id,
                    "title": prod.title,
                    "slug": prod.slug,
                    "seller_id": prod.seller_id,
                    "seller_shop_name": prod.seller.shop_name if prod.seller else "Artisan Shop",
                    "seller_slug": prod.seller.slug if prod.seller else "",
                    "unit_price_minor": unit_price,
                    "quantity": ci.quantity,
                    "line_total_minor": line_total,
                    "available_stock": prod.stock,
                    "primary_image_url": ordered_imgs[0].url if ordered_imgs else None,
                }
            )
        if not line_items:
            continue
        out.append(
            {
                "cart_id": cart.id,
                "user_id": cart.user_id,
                "customer_name": cart.user.name,
                "customer_email": cart.user.email,
                "total_units": total_units,
                "subtotal_minor": subtotal,
                "updated_at": cart.updated_at,
                "items": line_items,
            }
        )
    return out, total

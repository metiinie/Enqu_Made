"""Shopping cart CRUD, guest cart quote, and login cart merge (`docs/BUSINESS_RULES.md` §3 & §4)."""

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.exceptions import ConflictError, NotFoundError
from app.core.money import CURRENCY, add_minor, compute_listing_price_minor, multiply_minor
from app.models.catalogue import Product
from app.models.commerce import Cart, CartItem
from app.models.enums import ProductStatus, SellerStatus, UserStatus
from app.models.seller import SellerProfile
from app.models.user import User
from app.schemas.orders import CartLineInput, CartLineResponse, CartResponse
from app.services import admin_notifications as admin_notifications_service
from app.services import products as products_service


def _load_cart_with_products(db: Session, user_id: str) -> Cart | None:
    stmt = (
        sa.select(Cart)
        .options(
            selectinload(Cart.items)
            .joinedload(CartItem.product)
            .options(
                joinedload(Product.seller).joinedload(SellerProfile.user),
                joinedload(Product.category),
                selectinload(Product.images),
            )
        )
        .where(Cart.user_id == user_id)
    )
    return db.execute(stmt).scalar_one_or_none()


def _get_or_create_cart_with_products(db: Session, user_id: str) -> Cart:
    cart = _load_cart_with_products(db, user_id)
    if cart is None:
        cart = Cart(user_id=user_id)
        db.add(cart)
        db.flush()
        cart.items = []
    return cart


def _build_cart_line_response(
    product: Product,
    quantity: int,
    *,
    commission_bps: int = 0,
    buyer_user_id: str | None = None,
) -> CartLineResponse:
    ordered_imgs = sorted(product.images, key=lambda i: i.position)
    primary_url = ordered_imgs[0].url if ordered_imgs else None
    unavailable_reason: str | None = None
    if (
        product.deleted_at is not None
        or product.status != ProductStatus.PUBLISHED
        or product.seller.status != SellerStatus.APPROVED
        or product.seller.user.status != UserStatus.ACTIVE
        or not product.category.is_active
    ):
        unavailable_reason = "UNAVAILABLE"
    elif buyer_user_id is not None and product.seller.user_id == buyer_user_id:
        unavailable_reason = "OWN_SHOP"
    elif product.stock <= 0 or product.stock < quantity:
        unavailable_reason = "OUT_OF_STOCK"

    is_available = unavailable_reason is None
    unit_price_minor = compute_listing_price_minor(product.price_minor, commission_bps)
    line_total = multiply_minor(unit_price_minor, quantity)
    return CartLineResponse(
        product_id=product.id,
        title=product.title,
        slug=product.slug,
        seller_id=product.seller_id,
        seller_shop_name=product.seller.shop_name,
        seller_slug=product.seller.slug,
        unit_price_minor=unit_price_minor,
        quantity=quantity,
        line_total_minor=line_total,
        available_stock=product.stock,
        primary_image_url=primary_url,
        is_available=is_available,
        unavailable_reason=unavailable_reason,
    )


def _cart_to_response(
    db: Session,
    cart: Cart | None,
    *,
    user_id: str,
    warnings: list[str] | None = None,
) -> CartResponse:
    if cart is None or not cart.items:
        return CartResponse(
            items=[],
            subtotal_minor=0,
            currency=CURRENCY,
            warnings=list(warnings or []),
        )
    commission_bps = products_service.get_commission_bps(db)
    lines = [
        _build_cart_line_response(
            ci.product, ci.quantity, commission_bps=commission_bps, buyer_user_id=user_id
        )
        for ci in cart.items
    ]
    subtotal = add_minor(*(line.line_total_minor for line in lines if line.is_available))
    return CartResponse(
        items=lines,
        subtotal_minor=subtotal,
        currency=CURRENCY,
        warnings=list(warnings or []),
    )


def get_user_cart(
    db: Session,
    user_id: str,
    *,
    warnings: list[str] | None = None,
) -> CartResponse:
    cart = _load_cart_with_products(db, user_id)
    return _cart_to_response(db, cart, user_id=user_id, warnings=warnings)


def _is_product_publicly_purchasable(product: Product) -> bool:
    return (
        product.deleted_at is None
        and product.status == ProductStatus.PUBLISHED
        and product.seller.status == SellerStatus.APPROVED
        and product.seller.user.status == UserStatus.ACTIVE
        and product.category.is_active
    )


def _validate_purchasable_product(
    product: Product | None,
    *,
    buyer_user_id: str | None = None,
) -> Product:
    if product is None or not _is_product_publicly_purchasable(product):
        raise NotFoundError("Product is not available for purchase.")
    if buyer_user_id is not None and product.seller.user_id == buyer_user_id:
        raise ConflictError(
            "You cannot purchase products from your own shop.",
            code="SELF_PURCHASE_BLOCKED",
        )
    return product


def _load_purchasable_product(
    db: Session, product_id: str, *, buyer_user_id: str | None = None
) -> Product:
    stmt = (
        sa.select(Product)
        .options(
            joinedload(Product.seller).joinedload(SellerProfile.user),
            joinedload(Product.category),
            selectinload(Product.images),
        )
        .where(Product.id == product_id, Product.deleted_at.is_(None))
    )
    product = db.execute(stmt).scalar_one_or_none()
    return _validate_purchasable_product(product, buyer_user_id=buyer_user_id)


def set_cart_item_quantity(
    db: Session,
    *,
    user_id: str,
    product_id: str,
    quantity: int,
) -> CartResponse:
    cart = _get_or_create_cart_with_products(db, user_id)
    existing = next((ci for ci in cart.items if ci.product_id == product_id), None)

    if quantity == 0:
        if existing is not None:
            cart.items.remove(existing)
            db.delete(existing)
            db.flush()
        return _cart_to_response(db, cart, user_id=user_id)

    warnings: list[str] = []
    if existing is not None and quantity < existing.quantity:
        product_row = existing.product
        if product_row is None or product_row.deleted_at is not None or product_row.stock <= 0:
            cart.items.remove(existing)
            db.delete(existing)
            db.flush()
            if product_row is not None:
                warnings.append(
                    f"Removed '{product_row.title}' because it is currently out of stock."
                )
            return _cart_to_response(db, cart, user_id=user_id, warnings=warnings)

        effective_qty = min(quantity, product_row.stock)
        if effective_qty < quantity:
            warnings.append(
                f"Adjusted '{product_row.title}' to {effective_qty} (maximum available stock)."
            )
        existing.quantity = effective_qty
        db.flush()
        return _cart_to_response(db, cart, user_id=user_id, warnings=warnings)

    product = (
        _validate_purchasable_product(existing.product, buyer_user_id=user_id)
        if existing is not None
        else _load_purchasable_product(db, product_id, buyer_user_id=user_id)
    )
    if quantity > product.stock:
        raise ConflictError(
            f"Only {product.stock} unit(s) of '{product.title}' available in stock.",
            code="STOCK_INSUFFICIENT",
        )

    prev_qty = existing.quantity if existing is not None else 0
    if existing is None:
        new_item = CartItem(cart_id=cart.id, product_id=product.id, quantity=quantity)
        new_item.product = product
        cart.items.append(new_item)
        db.add(new_item)
    else:
        existing.quantity = quantity

    db.flush()
    if quantity > prev_qty:
        commission_bps = products_service.get_commission_bps(db)
        unit_price = compute_listing_price_minor(product.price_minor, commission_bps)
        admin_notifications_service.notify_cart_product_added(
            db,
            product=product,
            added_quantity=quantity - prev_qty,
            new_cart_quantity=quantity,
            unit_price_minor=unit_price,
            buyer=db.get(User, user_id),
            source="CART_ADD",
        )
    return _cart_to_response(db, cart, user_id=user_id)


def clear_user_cart(db: Session, user_id: str) -> None:
    cart = db.execute(sa.select(Cart).where(Cart.user_id == user_id)).scalar_one_or_none()
    if cart is not None:
        db.execute(sa.delete(CartItem).where(CartItem.cart_id == cart.id))
        db.flush()


def quote_guest_cart(db: Session, items: list[CartLineInput]) -> CartResponse:
    if not items:
        return CartResponse(items=[], subtotal_minor=0, currency=CURRENCY, warnings=[])

    agg: dict[str, int] = {}
    for line in items:
        pid = line.product_id.strip()
        agg[pid] = min(99, agg.get(pid, 0) + line.quantity)

    stmt = (
        sa.select(Product)
        .options(
            joinedload(Product.seller).joinedload(SellerProfile.user),
            joinedload(Product.category),
            selectinload(Product.images),
        )
        .where(Product.id.in_(list(agg.keys())), Product.deleted_at.is_(None))
    )
    products = {p.id: p for p in db.execute(stmt).scalars().unique().all()}

    commission_bps = products_service.get_commission_bps(db)
    lines: list[CartLineResponse] = []
    warnings: list[str] = []
    for pid, qty in agg.items():
        product = products.get(pid)
        if product is None or product.deleted_at is not None:
            warnings.append("Removed an unavailable item from your cart.")
            continue
        if not _is_product_publicly_purchasable(product):
            warnings.append(f"Removed '{product.title}' because it is no longer available.")
            continue
        if product.stock <= 0:
            warnings.append(f"'{product.title}' is currently out of stock.")
            lines.append(_build_cart_line_response(product, qty, commission_bps=commission_bps))
            continue
        if qty > product.stock:
            warnings.append(
                f"Adjusted '{product.title}' to {product.stock} (maximum available stock)."
            )
        capped_qty = min(qty, product.stock)
        lines.append(_build_cart_line_response(product, capped_qty, commission_bps=commission_bps))

    subtotal = add_minor(*(line.line_total_minor for line in lines if line.is_available))
    return CartResponse(
        items=lines,
        subtotal_minor=subtotal,
        currency=CURRENCY,
        warnings=warnings,
    )


def merge_guest_cart(
    db: Session,
    *,
    user_id: str,
    guest_items: list[CartLineInput],
) -> CartResponse:
    if not guest_items:
        return get_user_cart(db, user_id)

    cart = _get_or_create_cart_with_products(db, user_id)
    existing_by_product = {ci.product_id: ci for ci in cart.items}

    agg: dict[str, int] = {}
    for line in guest_items:
        pid = line.product_id.strip()
        agg[pid] = min(99, agg.get(pid, 0) + line.quantity)

    missing_pids = [pid for pid in agg if pid not in existing_by_product]
    fetched_products: dict[str, Product] = {}
    if missing_pids:
        stmt = (
            sa.select(Product)
            .options(
                joinedload(Product.seller).joinedload(SellerProfile.user),
                joinedload(Product.category),
                selectinload(Product.images),
            )
            .where(Product.id.in_(missing_pids), Product.deleted_at.is_(None))
        )
        fetched_products = {p.id: p for p in db.execute(stmt).scalars().unique().all()}

    warnings: list[str] = []
    for pid, guest_qty in agg.items():
        existing = existing_by_product.get(pid)
        product = existing.product if existing is not None else fetched_products.get(pid)
        if product is None or product.deleted_at is not None:
            warnings.append("An unavailable item was removed from your cart.")
            continue
        if not _is_product_publicly_purchasable(product):
            warnings.append(f"Removed '{product.title}' because it is no longer available.")
            continue
        if product.seller.user_id == user_id:
            warnings.append(
                f"Skipped '{product.title}' because you cannot purchase items from your own shop."
            )
            continue
        if product.stock <= 0:
            warnings.append(f"Skipped '{product.title}' because it is currently out of stock.")
            continue

        prev_qty = existing.quantity if existing is not None else 0
        desired = prev_qty + guest_qty
        capped = min(desired, product.stock)
        if capped <= 0:
            continue
        if capped < desired:
            warnings.append(f"Adjusted '{product.title}' to {capped} (maximum available stock).")

        if existing is None:
            new_row = CartItem(cart_id=cart.id, product_id=pid, quantity=capped)
            new_row.product = product
            cart.items.append(new_row)
            db.add(new_row)
            existing_by_product[pid] = new_row
        else:
            existing.quantity = capped

        if capped > prev_qty:
            commission_bps = products_service.get_commission_bps(db)
            unit_price = compute_listing_price_minor(product.price_minor, commission_bps)
            admin_notifications_service.notify_cart_product_added(
                db,
                product=product,
                added_quantity=capped - prev_qty,
                new_cart_quantity=capped,
                unit_price_minor=unit_price,
                buyer=db.get(User, user_id),
                source="CART_MERGE",
            )

    db.flush()
    return _cart_to_response(db, cart, user_id=user_id, warnings=warnings)


def record_guest_cart_add(
    db: Session,
    *,
    product_id: str,
    quantity: int,
    added_quantity: int,
    user: User | None = None,
) -> str | None:
    product = _load_purchasable_product(
        db,
        product_id.strip(),
        buyer_user_id=user.id if user is not None else None,
    )
    commission_bps = products_service.get_commission_bps(db)
    unit_price = compute_listing_price_minor(product.price_minor, commission_bps)
    notif = admin_notifications_service.notify_cart_product_added(
        db,
        product=product,
        added_quantity=added_quantity,
        new_cart_quantity=quantity,
        unit_price_minor=unit_price,
        buyer=user,
        source="GUEST_ADD" if user is None else "CART_ADD",
    )
    return notif.id if notif is not None else None

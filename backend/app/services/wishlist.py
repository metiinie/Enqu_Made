"""Customer wishlist business logic."""

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.exceptions import NotFoundError
from app.models.catalogue import Category, Product
from app.models.commerce import WishlistItem
from app.models.enums import ProductStatus, SellerStatus, UserStatus
from app.models.seller import SellerProfile
from app.models.user import User


def list_wishlist_products(db: Session, user_id: str) -> list[Product]:
    stmt = (
        sa.select(Product)
        .join(WishlistItem, WishlistItem.product_id == Product.id)
        .join(SellerProfile, Product.seller_id == SellerProfile.id)
        .join(User, SellerProfile.user_id == User.id)
        .join(Category, Product.category_id == Category.id)
        .options(
            joinedload(Product.category),
            joinedload(Product.seller),
            selectinload(Product.images),
        )
        .where(
            WishlistItem.user_id == user_id,
            Product.status == ProductStatus.PUBLISHED,
            Product.deleted_at.is_(None),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
            Category.is_active.is_(True),
        )
        .order_by(WishlistItem.created_at.desc(), Product.id.asc())
    )
    return list(db.execute(stmt).scalars().unique().all())


def add_to_wishlist(db: Session, *, user_id: str, product_id: str) -> None:
    stmt = (
        sa.select(Product.id)
        .join(SellerProfile, Product.seller_id == SellerProfile.id)
        .join(User, SellerProfile.user_id == User.id)
        .join(Category, Product.category_id == Category.id)
        .where(
            Product.id == product_id,
            Product.status == ProductStatus.PUBLISHED,
            Product.deleted_at.is_(None),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
            Category.is_active.is_(True),
        )
    )
    exists = db.execute(stmt).scalar_one_or_none()
    if exists is None:
        raise NotFoundError("Product not found.")

    already = db.execute(
        sa.select(WishlistItem.id).where(
            WishlistItem.user_id == user_id,
            WishlistItem.product_id == product_id,
        )
    ).scalar_one_or_none()
    if already is None:
        db.add(WishlistItem(user_id=user_id, product_id=product_id))
        db.flush()


def remove_from_wishlist(db: Session, *, user_id: str, product_id: str) -> None:
    db.execute(
        sa.delete(WishlistItem).where(
            WishlistItem.user_id == user_id,
            WishlistItem.product_id == product_id,
        )
    )
    db.flush()

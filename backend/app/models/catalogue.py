from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_id, utcnow
from app.db.types import JsonVariant, UuidStr
from app.models.enums import ProductStatus
from app.models.seller import seller_categories

if TYPE_CHECKING:
    from app.models.commerce import CartItem, OrderItem, WishlistItem
    from app.models.seller import Enquiry, SellerProfile
    from app.models.trust import Review


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(sa.String(120), nullable=False)
    slug: Mapped[str] = mapped_column(sa.String(140), nullable=False, unique=True)
    parent_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("categories.id"), nullable=True
    )
    position: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=True, server_default=sa.true()
    )
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    parent: Mapped[Category | None] = relationship(remote_side=[id], back_populates="children")
    children: Mapped[list[Category]] = relationship(back_populates="parent")
    products: Mapped[list[Product]] = relationship(back_populates="category")
    sellers: Mapped[list[SellerProfile]] = relationship(
        secondary=seller_categories, back_populates="categories"
    )


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        sa.CheckConstraint("stock >= 0", name="stock_non_negative"),
        sa.CheckConstraint("price_minor > 0", name="price_minor_positive"),
        sa.CheckConstraint(
            "lead_time_days IS NULL OR lead_time_days >= 0",
            name="lead_time_non_negative",
        ),
        sa.Index("ix_products_status_category_id", "status", "category_id"),
        sa.Index("ix_products_seller_id", "seller_id"),
    )

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    category_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("categories.id"), nullable=False
    )
    title: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    slug: Mapped[str] = mapped_column(sa.String(220), nullable=False, unique=True)
    description: Mapped[str] = mapped_column(sa.Text, nullable=False)
    materials: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    dimensions: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    attributes: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    price_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(
        sa.String(3), nullable=False, default="ETB", server_default="ETB"
    )
    stock: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0, server_default="0")
    lead_time_days: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    status: Mapped[ProductStatus] = mapped_column(
        sa.Enum(ProductStatus, native_enum=False, length=32),
        nullable=False,
        default=ProductStatus.DRAFT,
        server_default=ProductStatus.DRAFT.value,
    )
    status_reason: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=sa.func.now(),
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="products")
    category: Mapped[Category] = relationship(back_populates="products")
    images: Mapped[list[ProductImage]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    reviews: Mapped[list[Review]] = relationship(back_populates="product")
    order_items: Mapped[list[OrderItem]] = relationship(back_populates="product")
    cart_items: Mapped[list[CartItem]] = relationship(back_populates="product")
    wishlist: Mapped[list[WishlistItem]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    enquiries: Mapped[list[Enquiry]] = relationship(back_populates="product")


class ProductImage(Base):
    __tablename__ = "product_images"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    product_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    url: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    alt: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    position: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0, server_default="0")

    product: Mapped[Product] = relationship(back_populates="images")

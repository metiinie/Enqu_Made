from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_id, utcnow
from app.db.types import JsonVariant, UuidStr
from app.models.enums import EnquiryStatus, PayoutItemKind, PayoutStatus, SellerStatus

if TYPE_CHECKING:
    from app.models.catalogue import Category, Product
    from app.models.commerce import OrderItem, Shipment
    from app.models.trust import Review, SalesSummary, SellerBadge
    from app.models.user import User

seller_categories = sa.Table(
    "seller_categories",
    Base.metadata,
    sa.Column(
        "seller_id",
        UuidStr(),
        sa.ForeignKey("seller_profiles.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    sa.Column(
        "category_id",
        UuidStr(),
        sa.ForeignKey("categories.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class SellerProfile(Base):
    __tablename__ = "seller_profiles"
    __table_args__ = (sa.Index("ix_seller_profiles_status", "status"),)

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("users.id"), nullable=False, unique=True
    )
    shop_name: Mapped[str] = mapped_column(sa.String(160), nullable=False)
    slug: Mapped[str] = mapped_column(sa.String(180), nullable=False, unique=True)
    bio: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    city: Mapped[str] = mapped_column(sa.String(100), nullable=False)
    region: Mapped[str | None] = mapped_column(sa.String(100), nullable=True)
    profile_image_url: Mapped[str | None] = mapped_column(sa.String(512), nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(sa.String(512), nullable=True)
    contact_preference: Mapped[str | None] = mapped_column(sa.String(120), nullable=True)
    owner_full_name: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    contact_phone: Mapped[str | None] = mapped_column(sa.String(32), nullable=True)
    workshop_address: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    national_id_number: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    business_license_number: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    years_experience: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    status: Mapped[SellerStatus] = mapped_column(
        sa.Enum(SellerStatus, native_enum=False, length=32),
        nullable=False,
        default=SellerStatus.PENDING,
        server_default=SellerStatus.PENDING.value,
    )
    status_reason: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    payout_info: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    applied_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )
    approved_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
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

    user: Mapped[User] = relationship(back_populates="seller_profile")
    categories: Mapped[list[Category]] = relationship(
        secondary=seller_categories, back_populates="sellers"
    )
    documents: Mapped[list[SellerDocument]] = relationship(back_populates="seller")
    products: Mapped[list[Product]] = relationship(back_populates="seller")
    order_items: Mapped[list[OrderItem]] = relationship(back_populates="seller")
    shipments: Mapped[list[Shipment]] = relationship(back_populates="seller")
    reviews: Mapped[list[Review]] = relationship(back_populates="seller")
    summaries: Mapped[list[SalesSummary]] = relationship(back_populates="seller")
    badges: Mapped[list[SellerBadge]] = relationship(back_populates="seller")
    payouts: Mapped[list[Payout]] = relationship(back_populates="seller")
    enquiries: Mapped[list[Enquiry]] = relationship(back_populates="seller")


class SellerDocument(Base):
    __tablename__ = "seller_documents"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    file_key: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    original_filename: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="documents")


class Payout(Base):
    __tablename__ = "payouts"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    amount_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    method: Mapped[str | None] = mapped_column(sa.String(80), nullable=True)
    reference: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    status: Mapped[PayoutStatus] = mapped_column(
        sa.Enum(PayoutStatus, native_enum=False, length=32),
        nullable=False,
        default=PayoutStatus.PENDING,
        server_default=PayoutStatus.PENDING.value,
    )
    period_start: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    period_end: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[str | None] = mapped_column(UuidStr(), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="payouts")
    items: Mapped[list[PayoutItem]] = relationship(
        back_populates="payout", cascade="all, delete-orphan"
    )


class PayoutItem(Base):
    __tablename__ = "payout_items"
    __table_args__ = (
        sa.Index(
            "uq_payout_items_sale_order_item",
            "order_item_id",
            unique=True,
            postgresql_where=sa.text("kind = 'SALE' AND order_item_id IS NOT NULL"),
            sqlite_where=sa.text("kind = 'SALE' AND order_item_id IS NOT NULL"),
        ),
        sa.Index(
            "uq_payout_items_delivery_fee_shipment",
            "shipment_id",
            unique=True,
            postgresql_where=sa.text("kind = 'DELIVERY_FEE' AND shipment_id IS NOT NULL"),
            sqlite_where=sa.text("kind = 'DELIVERY_FEE' AND shipment_id IS NOT NULL"),
        ),
    )

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    payout_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("payouts.id", ondelete="CASCADE"), nullable=False
    )
    order_item_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("order_items.id"), nullable=True
    )
    shipment_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("shipments.id"), nullable=True
    )
    kind: Mapped[PayoutItemKind] = mapped_column(
        sa.Enum(PayoutItemKind, native_enum=False, length=32),
        nullable=False,
        default=PayoutItemKind.SALE,
        server_default=PayoutItemKind.SALE.value,
    )
    amount_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    note: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    payout: Mapped[Payout] = relationship(back_populates="items")
    order_item: Mapped[OrderItem | None] = relationship(back_populates="payout_items")
    shipment: Mapped[Shipment | None] = relationship(back_populates="payout_items")


class Enquiry(Base):
    __tablename__ = "enquiries"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        UuidStr(), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    product_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("products.id"), nullable=True
    )
    customer_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("users.id"), nullable=True
    )
    name: Mapped[str] = mapped_column(sa.String(160), nullable=False)
    email: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    message: Mapped[str] = mapped_column(sa.Text, nullable=False)
    reply: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    status: Mapped[EnquiryStatus] = mapped_column(
        sa.Enum(EnquiryStatus, native_enum=False, length=32),
        nullable=False,
        default=EnquiryStatus.OPEN,
        server_default=EnquiryStatus.OPEN.value,
    )
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="enquiries")
    product: Mapped[Product | None] = relationship(back_populates="enquiries")
    customer: Mapped[User | None] = relationship(back_populates="enquiries")

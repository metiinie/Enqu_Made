from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_id, utcnow
from app.models.enums import EnquiryStatus, PayoutStatus, SellerStatus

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
        sa.String(36),
        sa.ForeignKey("seller_profiles.id", ondelete="CASCADE"),
        primary_key=True,
    ),
    sa.Column(
        "category_id",
        sa.String(36),
        sa.ForeignKey("categories.id", ondelete="CASCADE"),
        primary_key=True,
    ),
)


class SellerProfile(Base):
    __tablename__ = "seller_profiles"
    __table_args__ = (sa.Index("ix_seller_profiles_status", "status"),)

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id"), nullable=False, unique=True
    )
    shop_name: Mapped[str] = mapped_column(sa.String(160), nullable=False)
    slug: Mapped[str] = mapped_column(sa.String(180), nullable=False, unique=True)
    bio: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    city: Mapped[str] = mapped_column(sa.String(100), nullable=False)
    region: Mapped[str | None] = mapped_column(sa.String(100), nullable=True)
    profile_image_url: Mapped[str | None] = mapped_column(sa.String(512), nullable=True)
    cover_image_url: Mapped[str | None] = mapped_column(sa.String(512), nullable=True)
    contact_preference: Mapped[str | None] = mapped_column(sa.String(120), nullable=True)
    status: Mapped[SellerStatus] = mapped_column(
        sa.Enum(SellerStatus, name="seller_status_enum"),
        nullable=False,
        default=SellerStatus.PENDING,
        server_default=SellerStatus.PENDING.value,
    )
    status_reason: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    payout_info: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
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

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    kind: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    file_key: Mapped[str] = mapped_column(sa.String(512), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="documents")


class Payout(Base):
    __tablename__ = "payouts"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    amount_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    method: Mapped[str | None] = mapped_column(sa.String(80), nullable=True)
    reference: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    status: Mapped[PayoutStatus] = mapped_column(
        sa.Enum(PayoutStatus, name="payout_status_enum"),
        nullable=False,
        default=PayoutStatus.PENDING,
        server_default=PayoutStatus.PENDING.value,
    )
    period_start: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    period_end: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_by_id: Mapped[str | None] = mapped_column(sa.String(36), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="payouts")


class Enquiry(Base):
    __tablename__ = "enquiries"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    product_id: Mapped[str | None] = mapped_column(
        sa.String(36), sa.ForeignKey("products.id"), nullable=True
    )
    customer_id: Mapped[str | None] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id"), nullable=True
    )
    name: Mapped[str] = mapped_column(sa.String(160), nullable=False)
    email: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    message: Mapped[str] = mapped_column(sa.Text, nullable=False)
    reply: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    status: Mapped[EnquiryStatus] = mapped_column(
        sa.Enum(EnquiryStatus, name="enquiry_status_enum"),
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

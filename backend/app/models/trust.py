from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_id, utcnow
from app.models.enums import BadgeType, RankPeriod, ReviewStatus

if TYPE_CHECKING:
    from app.models.catalogue import Product
    from app.models.commerce import OrderItem
    from app.models.seller import SellerProfile
    from app.models.user import User


class Review(Base):
    __tablename__ = "reviews"
    __table_args__ = (
        sa.CheckConstraint("product_stars >= 1 AND product_stars <= 5", name="product_stars_range"),
        sa.CheckConstraint(
            "seller_stars IS NULL OR (seller_stars >= 1 AND seller_stars <= 5)",
            name="seller_stars_range",
        ),
        sa.Index("ix_reviews_product_id_status", "product_id", "status"),
        sa.Index("ix_reviews_seller_id_status", "seller_id", "status"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    order_item_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("order_items.id"), nullable=False, unique=True
    )
    customer_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id"), nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("products.id"), nullable=False
    )
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    product_stars: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    seller_stars: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    body: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    status: Mapped[ReviewStatus] = mapped_column(
        sa.Enum(ReviewStatus, name="review_status_enum"),
        nullable=False,
        default=ReviewStatus.VISIBLE,
        server_default=ReviewStatus.VISIBLE.value,
    )
    hidden_reason: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    seller_response: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    seller_responded_at: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True), nullable=True
    )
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

    order_item: Mapped[OrderItem] = relationship(back_populates="review")
    customer: Mapped[User] = relationship(back_populates="reviews")
    product: Mapped[Product] = relationship(back_populates="reviews")
    seller: Mapped[SellerProfile] = relationship(back_populates="reviews")


class SalesSummary(Base):
    __tablename__ = "sales_summaries"
    __table_args__ = (
        sa.UniqueConstraint(
            "seller_id", "period", "period_start", "scope", name="uq_sales_summaries_key"
        ),
        sa.Index("ix_sales_summaries_rank_lookup", "period", "scope", "period_start", "rank"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    period: Mapped[RankPeriod] = mapped_column(
        sa.Enum(RankPeriod, name="rank_period_enum"), nullable=False
    )
    period_start: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False)
    period_end: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    scope: Mapped[str] = mapped_column(
        sa.String(64), nullable=False, default="all", server_default="all"
    )
    net_sales_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    completed_orders: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    accepted_orders: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=0, server_default="0"
    )
    fulfilled_orders: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=0, server_default="0"
    )
    rating_avg: Mapped[float | None] = mapped_column(sa.Float, nullable=True)
    rating_count: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=0, server_default="0"
    )
    score: Mapped[float | None] = mapped_column(sa.Float, nullable=True)
    score_breakdown: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    rank: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    computed_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="summaries")


class SellerBadge(Base):
    __tablename__ = "seller_badges"
    __table_args__ = (
        sa.UniqueConstraint(
            "seller_id", "type", "scope", name="uq_seller_badges_seller_type_scope"
        ),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    type: Mapped[BadgeType] = mapped_column(
        sa.Enum(BadgeType, name="badge_type_enum"), nullable=False
    )
    scope: Mapped[str] = mapped_column(
        sa.String(64), nullable=False, default="all", server_default="all"
    )
    awarded_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    seller: Mapped[SellerProfile] = relationship(back_populates="badges")

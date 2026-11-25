from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_id, utcnow
from app.models.enums import (
    ItemStatus,
    OrderStatus,
    PaymentStatus,
    RefundStatus,
    ShipmentStatus,
)

if TYPE_CHECKING:
    from app.models.catalogue import Product
    from app.models.seller import SellerProfile
    from app.models.trust import Review
    from app.models.user import User


class Cart(Base):
    __tablename__ = "carts"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=sa.func.now(),
    )

    user: Mapped[User] = relationship(back_populates="cart")
    items: Mapped[list[CartItem]] = relationship(
        back_populates="cart", cascade="all, delete-orphan"
    )


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (
        sa.UniqueConstraint("cart_id", "product_id", name="uq_cart_items_cart_product"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    cart_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("carts.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("products.id"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(sa.Integer, nullable=False)

    cart: Mapped[Cart] = relationship(back_populates="items")
    product: Mapped[Product] = relationship(back_populates="cart_items")


class WishlistItem(Base):
    __tablename__ = "wishlist_items"
    __table_args__ = (
        sa.UniqueConstraint("user_id", "product_id", name="uq_wishlist_items_user_product"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    user: Mapped[User] = relationship(back_populates="wishlist")
    product: Mapped[Product] = relationship(back_populates="wishlist")


class DeliveryZone(Base):
    __tablename__ = "delivery_zones"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(sa.String(120), nullable=False)
    cities: Mapped[list[str]] = mapped_column(ARRAY(sa.String(100)), nullable=False)
    fee_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    is_active: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=True, server_default=sa.true()
    )
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        sa.UniqueConstraint(
            "customer_id", "idempotency_key", name="uq_orders_customer_idempotency"
        ),
        sa.Index("ix_orders_customer_id_created_at", "customer_id", "created_at"),
        sa.Index("ix_orders_status_reserved_until", "status", "reserved_until"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    order_number: Mapped[str] = mapped_column(sa.String(40), nullable=False, unique=True)
    customer_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id"), nullable=False
    )
    status: Mapped[OrderStatus] = mapped_column(
        sa.Enum(OrderStatus, name="order_status_enum"),
        nullable=False,
        default=OrderStatus.PENDING_PAYMENT,
        server_default=OrderStatus.PENDING_PAYMENT.value,
    )
    payment_status: Mapped[PaymentStatus] = mapped_column(
        sa.Enum(PaymentStatus, name="payment_status_enum"),
        nullable=False,
        default=PaymentStatus.INITIATED,
        server_default=PaymentStatus.INITIATED.value,
    )
    subtotal_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    delivery_fee_minor: Mapped[int] = mapped_column(
        sa.BigInteger, nullable=False, default=0, server_default="0"
    )
    discount_minor: Mapped[int] = mapped_column(
        sa.BigInteger, nullable=False, default=0, server_default="0"
    )
    total_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(
        sa.String(3), nullable=False, default="ETB", server_default="ETB"
    )
    shipping_address: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    customer_note: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    reserved_until: Mapped[datetime | None] = mapped_column(
        sa.DateTime(timezone=True), nullable=True
    )
    placed_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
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

    customer: Mapped[User] = relationship(back_populates="orders")
    items: Mapped[list[OrderItem]] = relationship(back_populates="order")
    payments: Mapped[list[Payment]] = relationship(back_populates="order")
    shipments: Mapped[list[Shipment]] = relationship(back_populates="order")
    refunds: Mapped[list[Refund]] = relationship(back_populates="order")


class OrderItem(Base):
    __tablename__ = "order_items"
    __table_args__ = (
        sa.CheckConstraint(
            "refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity",
            name="refunded_minor_bounds",
        ),
        sa.CheckConstraint("quantity > 0", name="quantity_positive"),
        sa.Index("ix_order_items_seller_id_status", "seller_id", "status"),
        sa.Index("ix_order_items_delivered_at", "delivered_at"),
        sa.Index("ix_order_items_order_id", "order_id"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    order_id: Mapped[str] = mapped_column(sa.String(36), sa.ForeignKey("orders.id"), nullable=False)
    product_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("products.id"), nullable=False
    )
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    title_snapshot: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    unit_price_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    quantity: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    status: Mapped[ItemStatus] = mapped_column(
        sa.Enum(ItemStatus, name="item_status_enum"),
        nullable=False,
        default=ItemStatus.PENDING,
        server_default=ItemStatus.PENDING.value,
    )
    platform_fee_minor: Mapped[int] = mapped_column(
        sa.BigInteger, nullable=False, default=0, server_default="0"
    )
    refunded_quantity: Mapped[int] = mapped_column(
        sa.Integer, nullable=False, default=0, server_default="0"
    )
    refunded_minor: Mapped[int] = mapped_column(
        sa.BigInteger, nullable=False, default=0, server_default="0"
    )
    delivered_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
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

    order: Mapped[Order] = relationship(back_populates="items")
    product: Mapped[Product] = relationship(back_populates="order_items")
    seller: Mapped[SellerProfile] = relationship(back_populates="order_items")
    review: Mapped[Review | None] = relationship(back_populates="order_item", uselist=False)
    refunds: Mapped[list[Refund]] = relationship(back_populates="order_item")


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (
        sa.UniqueConstraint("provider", "provider_ref", name="uq_payments_provider_ref"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    order_id: Mapped[str] = mapped_column(sa.String(36), sa.ForeignKey("orders.id"), nullable=False)
    provider: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    tx_ref: Mapped[str] = mapped_column(sa.String(160), nullable=False, unique=True)
    provider_ref: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    amount_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    currency: Mapped[str] = mapped_column(
        sa.String(3), nullable=False, default="ETB", server_default="ETB"
    )
    status: Mapped[PaymentStatus] = mapped_column(
        sa.Enum(PaymentStatus, name="payment_status_enum", create_type=False),
        nullable=False,
        default=PaymentStatus.INITIATED,
        server_default=PaymentStatus.INITIATED.value,
    )
    raw_payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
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

    order: Mapped[Order] = relationship(back_populates="payments")
    refunds: Mapped[list[Refund]] = relationship(back_populates="payment")


class Refund(Base):
    __tablename__ = "refunds"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    order_id: Mapped[str] = mapped_column(sa.String(36), sa.ForeignKey("orders.id"), nullable=False)
    order_item_id: Mapped[str | None] = mapped_column(
        sa.String(36), sa.ForeignKey("order_items.id"), nullable=True
    )
    payment_id: Mapped[str | None] = mapped_column(
        sa.String(36), sa.ForeignKey("payments.id"), nullable=True
    )
    amount_minor: Mapped[int] = mapped_column(sa.BigInteger, nullable=False)
    reason: Mapped[str] = mapped_column(sa.Text, nullable=False)
    status: Mapped[RefundStatus] = mapped_column(
        sa.Enum(RefundStatus, name="refund_status_enum"),
        nullable=False,
        default=RefundStatus.REQUESTED,
        server_default=RefundStatus.REQUESTED.value,
    )
    decided_by_id: Mapped[str | None] = mapped_column(sa.String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )
    processed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)

    order: Mapped[Order] = relationship(back_populates="refunds")
    order_item: Mapped[OrderItem | None] = relationship(back_populates="refunds")
    payment: Mapped[Payment | None] = relationship(back_populates="refunds")


class Shipment(Base):
    __tablename__ = "shipments"
    __table_args__ = (
        sa.UniqueConstraint("order_id", "seller_id", name="uq_shipments_order_seller"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    order_id: Mapped[str] = mapped_column(sa.String(36), sa.ForeignKey("orders.id"), nullable=False)
    seller_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False
    )
    method: Mapped[str] = mapped_column(sa.String(32), nullable=False)
    fee_minor: Mapped[int] = mapped_column(
        sa.BigInteger, nullable=False, default=0, server_default="0"
    )
    tracking_ref: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    status: Mapped[ShipmentStatus] = mapped_column(
        sa.Enum(ShipmentStatus, name="shipment_status_enum"),
        nullable=False,
        default=ShipmentStatus.PENDING,
        server_default=ShipmentStatus.PENDING.value,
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

    order: Mapped[Order] = relationship(back_populates="shipments")
    seller: Mapped[SellerProfile] = relationship(back_populates="shipments")
    events: Mapped[list[ShipmentEvent]] = relationship(
        back_populates="shipment", cascade="all, delete-orphan"
    )


class ShipmentEvent(Base):
    __tablename__ = "shipment_events"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=new_id)
    shipment_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[ShipmentStatus] = mapped_column(
        sa.Enum(ShipmentStatus, name="shipment_status_enum", create_type=False),
        nullable=False,
    )
    note: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    actor_id: Mapped[str | None] = mapped_column(sa.String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    shipment: Mapped[Shipment] = relationship(back_populates="events")

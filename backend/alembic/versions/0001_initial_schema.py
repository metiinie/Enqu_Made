"""Initial Enku Made schema, CHECK constraints, and full-text search index.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-11-21
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    role_enum = postgresql.ENUM("CUSTOMER", "SELLER", "ADMIN", name="role_enum", create_type=False)
    user_status_enum = postgresql.ENUM(
        "ACTIVE", "SUSPENDED", name="user_status_enum", create_type=False
    )
    seller_status_enum = postgresql.ENUM(
        "PENDING",
        "NEEDS_INFO",
        "APPROVED",
        "REJECTED",
        "SUSPENDED",
        name="seller_status_enum",
        create_type=False,
    )
    product_status_enum = postgresql.ENUM(
        "DRAFT",
        "PENDING_REVIEW",
        "PUBLISHED",
        "PAUSED",
        "REJECTED",
        name="product_status_enum",
        create_type=False,
    )
    order_status_enum = postgresql.ENUM(
        "PENDING_PAYMENT",
        "PAID",
        "COMPLETED",
        "FAILED",
        "EXPIRED",
        "CANCELLED",
        name="order_status_enum",
        create_type=False,
    )
    payment_status_enum = postgresql.ENUM(
        "INITIATED", "PENDING", "SUCCESS", "FAILED", name="payment_status_enum", create_type=False
    )
    item_status_enum = postgresql.ENUM(
        "PENDING",
        "ACCEPTED",
        "PREPARING",
        "DISPATCHED",
        "DELIVERED",
        "CANCELLED",
        "REFUNDED",
        name="item_status_enum",
        create_type=False,
    )
    refund_status_enum = postgresql.ENUM(
        "REQUESTED",
        "APPROVED",
        "PROCESSED",
        "PENDING_MANUAL",
        "REJECTED",
        name="refund_status_enum",
        create_type=False,
    )
    shipment_status_enum = postgresql.ENUM(
        "PENDING", "READY", "DISPATCHED", "DELIVERED", "FAILED", name="shipment_status_enum", create_type=False
    )
    review_status_enum = postgresql.ENUM(
        "VISIBLE", "HIDDEN", name="review_status_enum", create_type=False
    )
    rank_period_enum = postgresql.ENUM(
        "WEEK", "MONTH", "ALL_TIME", name="rank_period_enum", create_type=False
    )
    badge_type_enum = postgresql.ENUM(
        "TOP_SELLER",
        "RISING_ARTISAN",
        "HIGHLY_RATED",
        "TRUSTED_SELLER",
        name="badge_type_enum",
        create_type=False,
    )
    payout_status_enum = postgresql.ENUM(
        "PENDING", "PAID", "CANCELLED", name="payout_status_enum", create_type=False
    )
    enquiry_status_enum = postgresql.ENUM(
        "OPEN", "ANSWERED", "CLOSED", name="enquiry_status_enum", create_type=False
    )
    feature_type_enum = postgresql.ENUM(
        "PRODUCT", "ARTISAN", "BANNER", "CATEGORY", name="feature_type_enum", create_type=False
    )

    for enum_type in (
        role_enum,
        user_status_enum,
        seller_status_enum,
        product_status_enum,
        order_status_enum,
        payment_status_enum,
        item_status_enum,
        refund_status_enum,
        shipment_status_enum,
        review_status_enum,
        rank_period_enum,
        badge_type_enum,
        payout_status_enum,
        enquiry_status_enum,
        feature_type_enum,
    ):
        enum_type.create(op.get_bind(), checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("phone", sa.String(32), nullable=True, unique=True),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", role_enum, nullable=False, server_default="CUSTOMER"),
        sa.Column("status", user_status_enum, nullable=False, server_default="ACTIVE"),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "user_sessions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_agent", sa.String(512), nullable=True),
        sa.Column("ip_address", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("ix_user_sessions_expires_at", "user_sessions", ["expires_at"])

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "addresses",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("label", sa.String(64), nullable=True),
        sa.Column("full_name", sa.String(160), nullable=False),
        sa.Column("phone", sa.String(32), nullable=False),
        sa.Column("city", sa.String(100), nullable=False),
        sa.Column("sub_city", sa.String(100), nullable=True),
        sa.Column("line1", sa.String(255), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "seller_profiles",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False, unique=True),
        sa.Column("shop_name", sa.String(160), nullable=False),
        sa.Column("slug", sa.String(180), nullable=False, unique=True),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("city", sa.String(100), nullable=False),
        sa.Column("region", sa.String(100), nullable=True),
        sa.Column("profile_image_url", sa.String(512), nullable=True),
        sa.Column("cover_image_url", sa.String(512), nullable=True),
        sa.Column("contact_preference", sa.String(120), nullable=True),
        sa.Column("status", seller_status_enum, nullable=False, server_default="PENDING"),
        sa.Column("status_reason", sa.Text(), nullable=True),
        sa.Column("payout_info", postgresql.JSONB(), nullable=True),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_seller_profiles_status", "seller_profiles", ["status"])

    op.create_table(
        "seller_documents",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("kind", sa.String(64), nullable=False),
        sa.Column("file_key", sa.String(512), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "categories",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("slug", sa.String(140), nullable=False, unique=True),
        sa.Column("parent_id", sa.String(36), sa.ForeignKey("categories.id"), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "seller_categories",
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("category_id", sa.String(36), sa.ForeignKey("categories.id", ondelete="CASCADE"), primary_key=True),
    )

    op.create_table(
        "products",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("category_id", sa.String(36), sa.ForeignKey("categories.id"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("slug", sa.String(220), nullable=False, unique=True),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("materials", sa.String(255), nullable=True),
        sa.Column("dimensions", sa.String(160), nullable=True),
        sa.Column("attributes", postgresql.JSONB(), nullable=True),
        sa.Column("price_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="ETB"),
        sa.Column("stock", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", product_status_enum, nullable=False, server_default="DRAFT"),
        sa.Column("status_reason", sa.Text(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("stock >= 0", name="ck_products_stock_non_negative"),
        sa.CheckConstraint("price_minor >= 0", name="ck_products_price_minor_non_negative"),
    )
    op.create_index("ix_products_status_category_id", "products", ["status", "category_id"])
    op.create_index("ix_products_seller_id", "products", ["seller_id"])
    op.execute(
        "CREATE INDEX ix_products_fts_gin ON products "
        "USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(description, '')))"
    )

    op.create_table(
        "product_images",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
        sa.Column("url", sa.String(512), nullable=False),
        sa.Column("alt", sa.String(255), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
    )

    op.create_table(
        "carts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "cart_items",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("cart_id", sa.String(36), sa.ForeignKey("carts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.UniqueConstraint("cart_id", "product_id", name="uq_cart_items_cart_product"),
    )

    op.create_table(
        "wishlist_items",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id", ondelete="CASCADE"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "product_id", name="uq_wishlist_items_user_product"),
    )

    op.create_table(
        "delivery_zones",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("cities", postgresql.ARRAY(sa.String(100)), nullable=False),
        sa.Column("fee_minor", sa.BigInteger(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "orders",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_number", sa.String(40), nullable=False, unique=True),
        sa.Column("customer_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("status", order_status_enum, nullable=False, server_default="PENDING_PAYMENT"),
        sa.Column("payment_status", payment_status_enum, nullable=False, server_default="INITIATED"),
        sa.Column("subtotal_minor", sa.BigInteger(), nullable=False),
        sa.Column("delivery_fee_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("discount_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("total_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="ETB"),
        sa.Column("shipping_address", postgresql.JSONB(), nullable=False),
        sa.Column("customer_note", sa.Text(), nullable=True),
        sa.Column("idempotency_key", sa.String(128), nullable=True),
        sa.Column("reserved_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("placed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("customer_id", "idempotency_key", name="uq_orders_customer_idempotency"),
    )
    op.create_index("ix_orders_customer_id_created_at", "orders", ["customer_id", "created_at"])
    op.create_index("ix_orders_status_reserved_until", "orders", ["status", "reserved_until"])

    op.create_table(
        "order_items",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), nullable=False),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("title_snapshot", sa.String(200), nullable=False),
        sa.Column("unit_price_minor", sa.BigInteger(), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("status", item_status_enum, nullable=False, server_default="PENDING"),
        sa.Column("platform_fee_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("refunded_quantity", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("refunded_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint(
            "refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity",
            name="ck_order_items_refunded_minor_bounds",
        ),
        sa.CheckConstraint("quantity > 0", name="ck_order_items_quantity_positive"),
    )
    op.create_index("ix_order_items_seller_id_status", "order_items", ["seller_id", "status"])
    op.create_index("ix_order_items_delivered_at", "order_items", ["delivered_at"])
    op.create_index("ix_order_items_order_id", "order_items", ["order_id"])

    op.create_table(
        "payments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("provider", sa.String(64), nullable=False),
        sa.Column("tx_ref", sa.String(160), nullable=False, unique=True),
        sa.Column("provider_ref", sa.String(160), nullable=True),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="ETB"),
        sa.Column("status", payment_status_enum, nullable=False, server_default="INITIATED"),
        sa.Column("raw_payload", postgresql.JSONB(), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("provider", "provider_ref", name="uq_payments_provider_ref"),
    )

    op.create_table(
        "refunds",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("order_item_id", sa.String(36), sa.ForeignKey("order_items.id"), nullable=True),
        sa.Column("payment_id", sa.String(36), sa.ForeignKey("payments.id"), nullable=True),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", refund_status_enum, nullable=False, server_default="REQUESTED"),
        sa.Column("decided_by_id", sa.String(36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "shipments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("method", sa.String(32), nullable=False),
        sa.Column("fee_minor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("tracking_ref", sa.String(160), nullable=True),
        sa.Column("status", shipment_status_enum, nullable=False, server_default="PENDING"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("order_id", "seller_id", name="uq_shipments_order_seller"),
    )

    op.create_table(
        "shipment_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("shipment_id", sa.String(36), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", shipment_status_enum, nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("actor_id", sa.String(36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "reviews",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_item_id", sa.String(36), sa.ForeignKey("order_items.id"), nullable=False, unique=True),
        sa.Column("customer_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), nullable=False),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("product_stars", sa.Integer(), nullable=False),
        sa.Column("seller_stars", sa.Integer(), nullable=True),
        sa.Column("body", sa.Text(), nullable=True),
        sa.Column("status", review_status_enum, nullable=False, server_default="VISIBLE"),
        sa.Column("hidden_reason", sa.Text(), nullable=True),
        sa.Column("seller_response", sa.Text(), nullable=True),
        sa.Column("seller_responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("product_stars >= 1 AND product_stars <= 5", name="ck_reviews_product_stars_range"),
        sa.CheckConstraint(
            "seller_stars IS NULL OR (seller_stars >= 1 AND seller_stars <= 5)",
            name="ck_reviews_seller_stars_range",
        ),
    )
    op.create_index("ix_reviews_product_id_status", "reviews", ["product_id", "status"])
    op.create_index("ix_reviews_seller_id_status", "reviews", ["seller_id", "status"])

    op.create_table(
        "sales_summaries",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("period", rank_period_enum, nullable=False),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("scope", sa.String(64), nullable=False, server_default="all"),
        sa.Column("net_sales_minor", sa.BigInteger(), nullable=False),
        sa.Column("completed_orders", sa.Integer(), nullable=False),
        sa.Column("accepted_orders", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("fulfilled_orders", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("rating_avg", sa.Float(), nullable=True),
        sa.Column("rating_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("score", sa.Float(), nullable=True),
        sa.Column("score_breakdown", postgresql.JSONB(), nullable=True),
        sa.Column("rank", sa.Integer(), nullable=True),
        sa.Column("computed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("seller_id", "period", "period_start", "scope", name="uq_sales_summaries_key"),
    )
    op.create_index(
        "ix_sales_summaries_rank_lookup",
        "sales_summaries",
        ["period", "scope", "period_start", "rank"],
    )

    op.create_table(
        "seller_badges",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("type", badge_type_enum, nullable=False),
        sa.Column("scope", sa.String(64), nullable=False, server_default="all"),
        sa.Column("awarded_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("seller_id", "type", "scope", name="uq_seller_badges_seller_type_scope"),
    )

    op.create_table(
        "payouts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("method", sa.String(80), nullable=True),
        sa.Column("reference", sa.String(160), nullable=True),
        sa.Column("status", payout_status_enum, nullable=False, server_default="PENDING"),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by_id", sa.String(36), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "enquiries",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("seller_id", sa.String(36), sa.ForeignKey("seller_profiles.id"), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id"), nullable=True),
        sa.Column("customer_id", sa.String(36), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("reply", sa.Text(), nullable=True),
        sa.Column("status", enquiry_status_enum, nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "homepage_features",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("type", feature_type_enum, nullable=False),
        sa.Column("ref_id", sa.String(64), nullable=True),
        sa.Column("payload", postgresql.JSONB(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "settings",
        sa.Column("key", sa.String(120), primary_key=True),
        sa.Column("value", postgresql.JSONB(), nullable=False),
        sa.Column("updated_by_id", sa.String(36), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("actor_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("action", sa.String(120), nullable=False),
        sa.Column("entity_type", sa.String(80), nullable=False),
        sa.Column("entity_id", sa.String(64), nullable=False),
        sa.Column("metadata", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_audit_logs_entity", "audit_logs", ["entity_type", "entity_id"])
    op.create_index("ix_audit_logs_actor_created", "audit_logs", ["actor_id", "created_at"])


def downgrade() -> None:
    op.drop_table("audit_logs")
    op.drop_table("settings")
    op.drop_table("homepage_features")
    op.drop_table("enquiries")
    op.drop_table("payouts")
    op.drop_table("seller_badges")
    op.drop_table("sales_summaries")
    op.drop_table("reviews")
    op.drop_table("shipment_events")
    op.drop_table("shipments")
    op.drop_table("refunds")
    op.drop_table("payments")
    op.drop_table("order_items")
    op.drop_table("orders")
    op.drop_table("delivery_zones")
    op.drop_table("wishlist_items")
    op.drop_table("cart_items")
    op.drop_table("carts")
    op.drop_table("product_images")
    op.drop_index("ix_products_fts_gin", table_name="products")
    op.drop_table("products")
    op.drop_table("seller_categories")
    op.drop_table("categories")
    op.drop_table("seller_documents")
    op.drop_table("seller_profiles")
    op.drop_table("addresses")
    op.drop_table("password_reset_tokens")
    op.drop_table("user_sessions")
    op.drop_table("users")

    for enum_name in (
        "feature_type_enum",
        "enquiry_status_enum",
        "payout_status_enum",
        "badge_type_enum",
        "rank_period_enum",
        "review_status_enum",
        "shipment_status_enum",
        "refund_status_enum",
        "item_status_enum",
        "payment_status_enum",
        "order_status_enum",
        "product_status_enum",
        "seller_status_enum",
        "user_status_enum",
        "role_enum",
    ):
        postgresql.ENUM(name=enum_name).drop(op.get_bind(), checkfirst=True)

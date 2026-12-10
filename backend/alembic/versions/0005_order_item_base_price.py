"""Add base_unit_price_minor snapshot column to order_items.

Revision ID: 0005_order_item_base_price
Revises: 0004_seller_onboarding_columns
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

revision: str = "0005_order_item_base_price"
down_revision: str | Sequence[str] | None = "0004_seller_onboarding_columns"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)
    order_item_cols = (
        set()
        if inspector is None
        else {c["name"] for c in inspector.get_columns("order_items")}
    )
    if offline or "base_unit_price_minor" not in order_item_cols:
        op.add_column(
            "order_items",
            sa.Column("base_unit_price_minor", sa.BigInteger(), nullable=True),
        )


def downgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)
    order_item_cols = (
        {"base_unit_price_minor"}
        if inspector is None
        else {c["name"] for c in inspector.get_columns("order_items")}
    )
    if offline or "base_unit_price_minor" in order_item_cols:
        op.drop_column("order_items", "base_unit_price_minor")

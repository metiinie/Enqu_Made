"""Add order_items.initial_platform_fee_minor and payout_items.shipment_id for Batch 3.

Revision ID: 0003_batch3_money_columns
Revises: 0002_v2_schema_upgrade
Create Date: 2026-12-07
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op
from sqlalchemy.dialects import postgresql

revision: str = "0003_batch3_money_columns"
down_revision: str | Sequence[str] | None = "0002_v2_schema_upgrade"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)

    order_item_cols = (
        set()
        if inspector is None
        else {col["name"] for col in inspector.get_columns("order_items")}
    )
    if "initial_platform_fee_minor" not in order_item_cols:
        op.add_column(
            "order_items",
            sa.Column(
                "initial_platform_fee_minor",
                sa.BigInteger(),
                nullable=False,
                server_default="0",
            ),
        )
        op.execute(
            "UPDATE order_items "
            "SET initial_platform_fee_minor = platform_fee_minor "
            "WHERE initial_platform_fee_minor = 0 AND refunded_minor = 0"
        )

    payout_item_cols = (
        set()
        if inspector is None
        else {col["name"] for col in inspector.get_columns("payout_items")}
    )
    if "shipment_id" not in payout_item_cols:
        shipment_col_type: sa.types.TypeEngine[object] = (
            postgresql.UUID(as_uuid=False) if is_pg else sa.String(36)
        )
        op.add_column(
            "payout_items",
            sa.Column(
                "shipment_id",
                shipment_col_type,
                sa.ForeignKey("shipments.id"),
                nullable=True,
            ),
        )

    payout_indexes = (
        set()
        if inspector is None
        else {idx["name"] for idx in inspector.get_indexes("payout_items")}
    )
    if "uq_payout_items_delivery_fee_shipment" not in payout_indexes:
        op.create_index(
            "uq_payout_items_delivery_fee_shipment",
            "payout_items",
            ["shipment_id"],
            unique=True,
            postgresql_where=sa.text("kind = 'DELIVERY_FEE' AND shipment_id IS NOT NULL"),
            sqlite_where=sa.text("kind = 'DELIVERY_FEE' AND shipment_id IS NOT NULL"),
        )


def downgrade() -> None:
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(op.get_bind())

    payout_indexes = (
        {"uq_payout_items_delivery_fee_shipment"}
        if inspector is None
        else {idx["name"] for idx in inspector.get_indexes("payout_items")}
    )
    if "uq_payout_items_delivery_fee_shipment" in payout_indexes:
        op.drop_index("uq_payout_items_delivery_fee_shipment", table_name="payout_items")

    payout_item_cols = (
        {"shipment_id"}
        if inspector is None
        else {col["name"] for col in inspector.get_columns("payout_items")}
    )
    if "shipment_id" in payout_item_cols:
        op.drop_column("payout_items", "shipment_id")

    order_item_cols = (
        {"initial_platform_fee_minor"}
        if inspector is None
        else {col["name"] for col in inspector.get_columns("order_items")}
    )
    if "initial_platform_fee_minor" in order_item_cols:
        op.drop_column("order_items", "initial_platform_fee_minor")

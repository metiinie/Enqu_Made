"""Add admin_notifications table for immediate cart and platform alerts.

Revision ID: 0006_admin_notifications
Revises: 0005_order_item_base_price
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

from app.db.types import JsonVariant, UuidStr

revision: str = "0006_admin_notifications"
down_revision: str | Sequence[str] | None = "0005_order_item_base_price"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)
    tables = set() if inspector is None else set(inspector.get_table_names())

    if offline or "admin_notifications" not in tables:
        op.create_table(
            "admin_notifications",
            sa.Column("id", UuidStr(), primary_key=True, nullable=False),
            sa.Column("kind", sa.String(length=64), nullable=False),
            sa.Column(
                "severity",
                sa.String(length=16),
                nullable=False,
                server_default="INFO",
            ),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("href", sa.String(length=255), nullable=True),
            sa.Column(
                "actor_user_id",
                UuidStr(),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("actor_label", sa.String(length=160), nullable=True),
            sa.Column("entity_type", sa.String(length=80), nullable=True),
            sa.Column("entity_id", sa.String(length=64), nullable=True),
            sa.Column("details", JsonVariant, nullable=True),
            sa.Column(
                "is_read",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.func.now(),
            ),
        )
        op.create_index(
            "ix_admin_notifications_read_created",
            "admin_notifications",
            ["is_read", "created_at"],
        )
        op.create_index(
            "ix_admin_notifications_kind_created",
            "admin_notifications",
            ["kind", "created_at"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)
    tables = {"admin_notifications"} if inspector is None else set(inspector.get_table_names())
    if offline or "admin_notifications" in tables:
        op.drop_index("ix_admin_notifications_kind_created", table_name="admin_notifications")
        op.drop_index("ix_admin_notifications_read_created", table_name="admin_notifications")
        op.drop_table("admin_notifications")

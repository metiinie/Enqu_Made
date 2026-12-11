"""Add stored_media_blobs table for durable local storage persistence across restarts.

Revision ID: 0007_stored_media_blobs
Revises: 0006_admin_notifications
Create Date: 2026-12-12
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

revision: str = "0007_stored_media_blobs"
down_revision: str | Sequence[str] | None = "0006_admin_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)
    tables = set() if inspector is None else set(inspector.get_table_names())

    if offline or "stored_media_blobs" not in tables:
        op.create_table(
            "stored_media_blobs",
            sa.Column("file_key", sa.String(length=512), primary_key=True, nullable=False),
            sa.Column("bucket", sa.String(length=16), nullable=False),
            sa.Column("content_type", sa.String(length=80), nullable=False),
            sa.Column("data", sa.LargeBinary(), nullable=False),
            sa.Column(
                "created_at",
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.func.now(),
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)
    tables = {"stored_media_blobs"} if inspector is None else set(inspector.get_table_names())
    if offline or "stored_media_blobs" in tables:
        op.drop_table("stored_media_blobs")

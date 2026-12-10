"""Add seller onboarding profile columns and seller_documents.original_filename.

Revision ID: 0004_seller_onboarding_columns
Revises: 0003_batch3_money_columns
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

revision: str = "0004_seller_onboarding_columns"
down_revision: str | Sequence[str] | None = "0003_batch3_money_columns"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_SELLER_PROFILE_COLUMNS: tuple[tuple[str, sa.types.TypeEngine[object]], ...] = (
    ("owner_full_name", sa.String(160)),
    ("contact_phone", sa.String(32)),
    ("workshop_address", sa.String(255)),
    ("national_id_number", sa.String(64)),
    ("business_license_number", sa.String(64)),
    ("years_experience", sa.Integer()),
)


def upgrade() -> None:
    bind = op.get_bind()
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(bind)

    seller_cols = (
        set()
        if inspector is None
        else {col["name"] for col in inspector.get_columns("seller_profiles")}
    )
    for col_name, col_type in _SELLER_PROFILE_COLUMNS:
        if col_name not in seller_cols:
            op.add_column("seller_profiles", sa.Column(col_name, col_type, nullable=True))

    doc_cols = (
        set()
        if inspector is None
        else {col["name"] for col in inspector.get_columns("seller_documents")}
    )
    if "original_filename" not in doc_cols:
        op.add_column(
            "seller_documents",
            sa.Column("original_filename", sa.String(255), nullable=True),
        )


def downgrade() -> None:
    offline = context.is_offline_mode()
    inspector = None if offline else sa.inspect(op.get_bind())

    doc_cols = (
        {"original_filename"}
        if inspector is None
        else {col["name"] for col in inspector.get_columns("seller_documents")}
    )
    if "original_filename" in doc_cols:
        op.drop_column("seller_documents", "original_filename")

    seller_cols = (
        {name for name, _ in _SELLER_PROFILE_COLUMNS}
        if inspector is None
        else {col["name"] for col in inspector.get_columns("seller_profiles")}
    )
    for col_name, _ in reversed(_SELLER_PROFILE_COLUMNS):
        if col_name in seller_cols:
            op.drop_column("seller_profiles", col_name)

"""Initial Enku Made v2 schema, native UUIDs, CHECK constraints, pg_trgm & simple FTS indexes.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-11-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.models import Base  # noqa: F401 — registers all ORM metadata

revision: str = "0001_initial_schema"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    if is_pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")

    # Create all v2 tables, CHECK constraints, unique constraints, and standard indexes
    # directly from Base.metadata so PostgreSQL DDL matches the ORM 1:1.
    Base.metadata.create_all(bind=bind)

    if is_pg:
        # Generated simple-config tsvector + GIN index and trigram GIN index on products.title
        op.execute(
            """
            ALTER TABLE products
            ADD COLUMN IF NOT EXISTS search_vector tsvector
            GENERATED ALWAYS AS (
                to_tsvector(
                    'simple',
                    coalesce(title, '') || ' ' ||
                    coalesce(description, '') || ' ' ||
                    coalesce(materials, '')
                )
            ) STORED
            """
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_products_search_vector "
            "ON products USING gin (search_vector)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_products_title_trgm "
            "ON products USING gin (title gin_trgm_ops)"
        )

        # Append-only protection triggers for order_events and audit_logs (`DATA_MODEL.md` v2)
        op.execute(
            """
            CREATE OR REPLACE FUNCTION enku_forbid_mutation() RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'Table % is append-only', TG_TABLE_NAME;
            END;
            $$ LANGUAGE plpgsql;
            """
        )
        for tbl in ("order_events", "audit_logs"):
            op.execute(f"DROP TRIGGER IF EXISTS trg_{tbl}_append_only ON {tbl}")
            op.execute(
                f"""
                CREATE TRIGGER trg_{tbl}_append_only
                BEFORE UPDATE OR DELETE ON {tbl}
                FOR EACH ROW EXECUTE FUNCTION enku_forbid_mutation();
                """
            )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for tbl in ("order_events", "audit_logs"):
            op.execute(f"DROP TRIGGER IF EXISTS trg_{tbl}_append_only ON {tbl}")
        op.execute("DROP FUNCTION IF EXISTS enku_forbid_mutation()")
    Base.metadata.drop_all(bind=bind)

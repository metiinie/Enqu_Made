"""In-place v1-to-v2 schema upgrade (idempotent on fresh v2 databases).

Revision ID: 0002_v2_schema_upgrade
Revises: 0001_initial_schema
Create Date: 2026-11-26
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import context, op

from app.models import Base  # noqa: F401 — registers all ORM metadata

revision: str = "0002_v2_schema_upgrade"
down_revision: str | Sequence[str] | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_UUID_COLUMNS: tuple[tuple[str, str], ...] = (
    ("users", "id"),
    ("user_sessions", "id"),
    ("user_sessions", "user_id"),
    ("password_reset_tokens", "id"),
    ("password_reset_tokens", "user_id"),
    ("addresses", "id"),
    ("addresses", "user_id"),
    ("seller_profiles", "id"),
    ("seller_profiles", "user_id"),
    ("seller_documents", "id"),
    ("seller_documents", "seller_id"),
    ("seller_categories", "seller_id"),
    ("seller_categories", "category_id"),
    ("categories", "id"),
    ("categories", "parent_id"),
    ("products", "id"),
    ("products", "seller_id"),
    ("products", "category_id"),
    ("product_images", "id"),
    ("product_images", "product_id"),
    ("carts", "id"),
    ("carts", "user_id"),
    ("cart_items", "id"),
    ("cart_items", "cart_id"),
    ("cart_items", "product_id"),
    ("wishlist_items", "user_id"),
    ("wishlist_items", "product_id"),
    ("delivery_zones", "id"),
    ("orders", "id"),
    ("orders", "customer_id"),
    ("shipments", "id"),
    ("shipments", "order_id"),
    ("shipments", "seller_id"),
    ("order_items", "id"),
    ("order_items", "order_id"),
    ("order_items", "product_id"),
    ("order_items", "seller_id"),
    ("payments", "id"),
    ("payments", "order_id"),
    ("refunds", "id"),
    ("refunds", "order_id"),
    ("refunds", "order_item_id"),
    ("refunds", "payment_id"),
    ("refunds", "decided_by_id"),
    ("reviews", "id"),
    ("reviews", "order_item_id"),
    ("reviews", "customer_id"),
    ("reviews", "product_id"),
    ("reviews", "seller_id"),
    ("sales_summaries", "id"),
    ("sales_summaries", "seller_id"),
    ("seller_badges", "id"),
    ("seller_badges", "seller_id"),
    ("payouts", "id"),
    ("payouts", "seller_id"),
    ("payouts", "created_by_id"),
    ("enquiries", "id"),
    ("enquiries", "seller_id"),
    ("enquiries", "product_id"),
    ("enquiries", "customer_id"),
    ("homepage_features", "id"),
    ("settings", "updated_by_id"),
    ("audit_logs", "id"),
    ("audit_logs", "actor_id"),
)


def _upgrade_postgres_v1_if_needed(bind: sa.Connection) -> None:
    # Drop legacy v1 shipment_events before UUID FK conversion
    bind.execute(sa.text("DROP TABLE IF EXISTS shipment_events CASCADE"))

    # Check if any UUID column on existing tables is still VARCHAR from v1
    varchar_uuid_cols = list(
        bind.execute(
            sa.text(
                """
                SELECT table_name, column_name, is_nullable
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND data_type IN ('character varying', 'text')
                """
            )
        ).fetchall()
    )
    target_set = set(_UUID_COLUMNS)
    to_convert = [
        (str(t), str(c), str(nullable) == "YES")
        for t, c, nullable in varchar_uuid_cols
        if (str(t), str(c)) in target_set
    ]

    if to_convert:
        saved_fks = list(
            bind.execute(
                sa.text(
                    """
                    SELECT cl.relname AS table_name,
                           con.conname AS constraint_name,
                           pg_get_constraintdef(con.oid) AS constraint_def
                    FROM pg_constraint con
                    JOIN pg_class cl ON cl.oid = con.conrelid
                    JOIN pg_namespace ns ON ns.oid = cl.relnamespace
                    WHERE ns.nspname = 'public' AND con.contype = 'f'
                    """
                )
            ).fetchall()
        )
        for tbl_name, con_name, _ in saved_fks:
            bind.execute(sa.text(f'ALTER TABLE "{tbl_name}" DROP CONSTRAINT IF EXISTS "{con_name}"'))

        for tbl_name, col_name, is_nullable in to_convert:
            expr = (
                f'CASE WHEN "{col_name}" IS NULL OR "{col_name}" = \'\' '
                f'THEN NULL ELSE "{col_name}"::uuid END'
                if is_nullable
                else f'"{col_name}"::uuid'
            )
            bind.execute(
                sa.text(
                    f'ALTER TABLE "{tbl_name}" '
                    f'ALTER COLUMN "{col_name}" TYPE uuid USING ({expr})'
                )
            )

        for tbl_name, con_name, con_def in saved_fks:
            bind.execute(
                sa.text(f'ALTER TABLE "{tbl_name}" ADD CONSTRAINT "{con_name}" {con_def}')
            )

    # Add v2 columns on existing v1 tables idempotently
    ddl_statements = (
        "ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ",
        "ALTER TABLE products ADD COLUMN IF NOT EXISTS lead_time_days INTEGER",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS idempotency_hash VARCHAR(128)",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ",
        "ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ",
        (
            "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS shipment_id UUID "
            "REFERENCES shipments(id)"
        ),
        "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS rank_excluded_at TIMESTAMPTZ",
        "ALTER TABLE order_items ADD COLUMN IF NOT EXISTS rank_excluded_reason TEXT",
        (
            "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS kind VARCHAR(32) "
            "NOT NULL DEFAULT 'ITEM'"
        ),
        (
            "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS reason_code VARCHAR(32) "
            "NOT NULL DEFAULT 'OTHER'"
        ),
        "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS customer_note TEXT",
        "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS admin_note TEXT",
        (
            "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS requested_by_id UUID "
            "REFERENCES users(id)"
        ),
        "ALTER TABLE refunds ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ",
        "ALTER TABLE settings ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ",
        (
            "ALTER TABLE settings ADD COLUMN IF NOT EXISTS confirmed_by_id UUID "
            "REFERENCES users(id)"
        ),
        "ALTER TABLE audit_logs ALTER COLUMN actor_id DROP NOT NULL",
        "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64)",
        "ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS request_id VARCHAR(128)",
    )
    for stmt in ddl_statements:
        bind.execute(sa.text(stmt))

    # Rename v1 audit_logs.metadata -> audit_logs.details if needed
    has_audit_meta = bind.execute(
        sa.text(
            """
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'audit_logs'
              AND column_name = 'metadata'
            """
        )
    ).scalar_one_or_none()
    has_audit_details = bind.execute(
        sa.text(
            """
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'audit_logs'
              AND column_name = 'details'
            """
        )
    ).scalar_one_or_none()
    if has_audit_meta and not has_audit_details:
        bind.execute(sa.text("ALTER TABLE audit_logs RENAME COLUMN metadata TO details"))
    elif not has_audit_details:
        bind.execute(sa.text("ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS details JSONB"))

    # Migrate any v1 shipment status tokens ('READY' -> 'ACCEPTED', 'FAILED' -> 'CANCELLED')
    bind.execute(sa.text("UPDATE shipments SET status = 'ACCEPTED' WHERE status = 'READY'"))
    bind.execute(sa.text("UPDATE shipments SET status = 'CANCELLED' WHERE status = 'FAILED'"))

    # Backfill order_items.shipment_id where missing
    bind.execute(
        sa.text(
            """
            UPDATE order_items oi
            SET shipment_id = s.id
            FROM shipments s
            WHERE oi.shipment_id IS NULL
              AND s.order_id = oi.order_id
              AND s.seller_id = oi.seller_id
            """
        )
    )


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"
    is_offline = context.is_offline_mode()

    if is_pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
        if not is_offline:
            _upgrade_postgres_v1_if_needed(bind)

    if not is_offline:
        # Create all missing v2 tables, constraints, and indexes (`order_events`, `payout_items`,
        # `content_pages`, `email_outbox`, `rate_limit_counters`, `email_verification_tokens`).
        Base.metadata.create_all(bind=bind)

    if is_pg:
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
    # Non-destructive downgrade step to 0001_initial_schema
    pass

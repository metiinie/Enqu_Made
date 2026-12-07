"""PostgreSQL integration checks for database-level CHECK constraints:
- `products.stock >= 0`
- `order_items.refunded_minor >= 0 AND refunded_minor <= unit_price_minor * quantity`
- `reviews.product_stars BETWEEN 1 AND 5`

Runs automatically when DATABASE_URL points to a reachable migrated `enku_made`
PostgreSQL database; skipped cleanly otherwise so local SQLite runs stay green.
"""

import uuid

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError, InternalError, OperationalError, ProgrammingError

from app.db.session import SessionLocal, engine
from app.main import app
from app.models import AuditLog, Category, Order, OrderItem, Product, Review, SellerProfile, User
from tests.integration.postgres_helper import is_postgres_tests_required


def _db_ready() -> bool:
    try:
        with engine.connect() as conn:
            result = conn.execute(sa.text("SELECT to_regclass('public.products')")).scalar()
            return result == "products"
    except OperationalError:
        return False


def ensure_migrated_postgres_or_skip(*, db_ready: bool | None = None) -> None:
    """Fail if REQUIRE_POSTGRES_TESTS=1 and DB is unavailable; otherwise skip locally."""
    ready = _db_ready() if db_ready is None else db_ready
    if ready:
        return
    if is_postgres_tests_required():
        raise RuntimeError(
            "Migrated PostgreSQL database is required (REQUIRE_POSTGRES_TESTS=1) "
            "but is not reachable or migrated."
        )
    pytest.skip("Migrated PostgreSQL enku_made database not reachable")


def test_check_constraints_enforced_at_database_level() -> None:
    ensure_migrated_postgres_or_skip()
    suffix = uuid.uuid4().hex[:8]
    with SessionLocal() as db:
        user = User(
            name="Constraint Test",
            email=f"constraint-{suffix}@example.com",
            password_hash="x",
        )
        db.add(user)
        db.flush()

        seller = SellerProfile(
            user_id=user.id,
            shop_name=f"Constraint Shop {suffix}",
            slug=f"constraint-shop-{suffix}",
            city="Addis Ababa",
        )
        category = Category(name=f"Constraint Cat {suffix}", slug=f"constraint-cat-{suffix}")
        db.add_all([seller, category])
        db.flush()

        # 1. Negative stock rejected
        bad_product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Impossible Stock",
            slug=f"impossible-stock-{suffix}",
            description="Should fail CHECK (stock >= 0)",
            price_minor=10_000,
            stock=-1,
        )
        db.add(bad_product)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

    with SessionLocal() as db:
        user = User(
            name="Bounds Test",
            email=f"bounds-{suffix}@example.com",
            password_hash="x",
        )
        db.add(user)
        db.flush()
        seller = SellerProfile(
            user_id=user.id,
            shop_name=f"Bounds Shop {suffix}",
            slug=f"bounds-shop-{suffix}",
            city="Addis Ababa",
        )
        category = Category(name=f"Bounds Cat {suffix}", slug=f"bounds-cat-{suffix}")
        db.add_all([seller, category])
        db.flush()
        product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Valid Product",
            slug=f"valid-product-{suffix}",
            description="Valid stock for order item constraint checks",
            price_minor=10_000,
            stock=5,
        )
        order = Order(
            order_number=f"ENK-CHK-{suffix}",
            customer_id=user.id,
            subtotal_minor=10_000,
            delivery_fee_minor=0,
            total_minor=10_000,
            shipping_address={"city": "Addis Ababa"},
        )
        db.add_all([product, order])
        db.flush()

        # 2. Refund exceeding line total rejected
        bad_item = OrderItem(
            order_id=order.id,
            product_id=product.id,
            seller_id=seller.id,
            title_snapshot="Valid Product",
            unit_price_minor=10_000,
            quantity=1,
            refunded_minor=10_001,
        )
        db.add(bad_item)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

    with SessionLocal() as db:
        user = User(
            name="Review Star Test",
            email=f"stars-{suffix}@example.com",
            password_hash="x",
        )
        db.add(user)
        db.flush()
        seller = SellerProfile(
            user_id=user.id,
            shop_name=f"Stars Shop {suffix}",
            slug=f"stars-shop-{suffix}",
            city="Addis Ababa",
        )
        category = Category(name=f"Stars Cat {suffix}", slug=f"stars-cat-{suffix}")
        db.add_all([seller, category])
        db.flush()
        product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Star Product",
            slug=f"star-product-{suffix}",
            description="Valid product",
            price_minor=10_000,
            stock=5,
        )
        order = Order(
            order_number=f"ENK-STR-{suffix}",
            customer_id=user.id,
            subtotal_minor=10_000,
            delivery_fee_minor=0,
            total_minor=10_000,
            shipping_address={"city": "Addis Ababa"},
        )
        db.add_all([product, order])
        db.flush()
        valid_item = OrderItem(
            order_id=order.id,
            product_id=product.id,
            seller_id=seller.id,
            title_snapshot="Star Product",
            unit_price_minor=10_000,
            quantity=1,
        )
        db.add(valid_item)
        db.flush()

        # 3. Out-of-range review stars rejected
        bad_review = Review(
            order_item_id=valid_item.id,
            customer_id=user.id,
            product_id=product.id,
            seller_id=seller.id,
            product_stars=6,
        )
        db.add(bad_review)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

    # 4. Append-only trigger blocks UPDATE/DELETE on `audit_logs` (`DATA_MODEL.md` v2)
    with SessionLocal() as db:
        log = AuditLog(
            actor_id=None,
            action="test.append_only",
            entity_type="System",
            entity_id=f"chk-{suffix}",
            details={"check": True},
        )
        db.add(log)
        db.flush()
        with pytest.raises((InternalError, ProgrammingError, OperationalError)):
            db.execute(
                sa.text("DELETE FROM audit_logs WHERE id = :id"),
                {"id": log.id},
            )
        db.rollback()


def test_live_postgres_readiness_and_fts_trigram_search() -> None:
    ensure_migrated_postgres_or_skip()
    with TestClient(app) as client:
        ready = client.get("/api/v1/health/ready")
        assert ready.status_code == 200
        assert ready.json()["status"] == "ready"

        # Exact `'simple'` tsvector search
        exact = client.get("/api/v1/products?q=Gabi")
        assert exact.status_code == 200
        assert exact.json()["total"] >= 1

        # Typo-tolerant `pg_trgm` search ('Jebna' -> 'Jebena')
        trgm = client.get("/api/v1/products?q=Jebna")
        assert trgm.status_code == 200
        assert any("Jebena" in item["title"] for item in trgm.json()["items"])

        # Advisory-locked scheduled job over Neon `-pooler` (`pg_try_advisory_xact_lock`)
        from app.jobs import send_emails

        with SessionLocal() as db:
            processed = send_emails.run_job(db)
            assert processed >= 0

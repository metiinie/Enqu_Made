"""PostgreSQL integration checks for Phase 0 schema & CHECK constraints.

Runs automatically when DATABASE_URL points to a reachable migrated `enku_made`
PostgreSQL database; skipped cleanly otherwise so unit CI stays green without DB.
"""

import pytest
import sqlalchemy as sa
from sqlalchemy.exc import IntegrityError, OperationalError

from app.db.session import SessionLocal, engine
from app.models import Category, Product, SellerProfile, User


def _db_ready() -> bool:
    try:
        with engine.connect() as conn:
            result = conn.execute(sa.text("SELECT to_regclass('public.products')")).scalar()
            return result == "products"
    except OperationalError:
        return False


@pytest.mark.skipif(not _db_ready(), reason="Migrated PostgreSQL enku_made database not reachable")
def test_check_constraint_rejects_negative_stock() -> None:
    with SessionLocal() as db:
        user = User(name="Constraint Test", email="constraint-test@example.com", password_hash="x")
        db.add(user)
        db.flush()
        seller = SellerProfile(
            user_id=user.id,
            shop_name="Constraint Shop",
            slug="constraint-shop-test",
            city="Addis Ababa",
        )
        category = Category(name="Constraint Cat", slug="constraint-cat-test")
        db.add_all([seller, category])
        db.flush()

        bad_product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Impossible Stock",
            slug="impossible-stock-test",
            description="Should fail CHECK (stock >= 0)",
            price_minor=10_000,
            stock=-1,
        )
        db.add(bad_product)
        with pytest.raises(IntegrityError):
            db.flush()
        db.rollback()

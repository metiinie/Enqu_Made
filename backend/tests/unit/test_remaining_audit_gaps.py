"""Fail-before / pass-after tests for remaining audit gaps (M4, L2, v1 crypto removal)."""

import warnings
from collections.abc import Generator
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.crypto import decrypt_sensitive_dict
from app.core.exceptions import ValidationAppError
from app.core.security import hash_password
from app.db.seed import seed_phase1
from app.models import Base, Category, Product, SellerProfile, User
from app.models.enums import ProductStatus, Role, SellerStatus, UserStatus
from app.schemas.orders import CartLineInput
from app.services.cart import quote_guest_cart
from app.services.settings import invalidate_settings_cache
from tests.unit.test_batch4_aesgcm_crypto import _make_legacy_v1_stored


@pytest.fixture()
def gap_db() -> Generator[sessionmaker[Session], None, None]:
    invalidate_settings_cache()
    engine = sa.create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @sa.event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection: object, _connection_record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    session_local = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )
    with session_local() as db:
        seed_phase1(db)
        db.commit()
    yield session_local
    engine.dispose()


def test_guest_cart_quote_rejects_suspended_seller_inactive_category_and_warns(
    gap_db: sessionmaker[Session],
) -> None:
    """Medium #4: guest cart quote must check user ACTIVE & category is_active and emit warnings."""
    with gap_db() as db:
        active_cat = (
            db.execute(sa.select(Category).where(Category.is_active.is_(True))).scalars().first()
        )
        assert active_cat is not None

        inactive_cat = Category(
            name="Retired Category",
            slug="retired-category",
            is_active=False,
        )
        db.add(inactive_cat)
        db.flush()

        suspended_owner = User(
            name="Suspended Seller",
            email="susp-seller@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.SELLER,
            status=UserStatus.SUSPENDED,
        )
        active_owner = User(
            name="Active Seller",
            email="active-seller@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.SELLER,
            status=UserStatus.ACTIVE,
        )
        db.add_all([suspended_owner, active_owner])
        db.flush()

        susp_profile = SellerProfile(
            user_id=suspended_owner.id,
            shop_name="Suspended Shop",
            slug="suspended-shop",
            city="Addis Ababa",
            status=SellerStatus.APPROVED,
            categories=[active_cat],
        )
        act_profile = SellerProfile(
            user_id=active_owner.id,
            shop_name="Active Shop",
            slug="active-shop",
            city="Addis Ababa",
            status=SellerStatus.APPROVED,
            categories=[active_cat],
        )
        db.add_all([susp_profile, act_profile])
        db.flush()

        prod_susp_owner = Product(
            seller_id=susp_profile.id,
            category_id=active_cat.id,
            title="Suspended Seller Item",
            slug="suspended-seller-item",
            description="Handmade craft from a suspended user.",
            price_minor=100_000,
            stock=5,
            status=ProductStatus.PUBLISHED,
        )
        prod_inactive_cat = Product(
            seller_id=act_profile.id,
            category_id=inactive_cat.id,
            title="Inactive Category Item",
            slug="inactive-category-item",
            description="Handmade craft in an inactive category.",
            price_minor=120_000,
            stock=5,
            status=ProductStatus.PUBLISHED,
        )
        prod_valid = Product(
            seller_id=act_profile.id,
            category_id=active_cat.id,
            title="Valid Active Craft",
            slug="valid-active-craft",
            description="Valid handmade Ethiopian craft item.",
            price_minor=80_000,
            stock=5,
            status=ProductStatus.PUBLISHED,
        )
        db.add_all([prod_susp_owner, prod_inactive_cat, prod_valid])
        db.commit()

        result = quote_guest_cart(
            db,
            [
                CartLineInput(product_id=prod_susp_owner.id, quantity=1),
                CartLineInput(product_id=prod_inactive_cat.id, quantity=1),
                CartLineInput(product_id="nonexistent-product-id", quantity=1),
                CartLineInput(product_id=prod_valid.id, quantity=2),
            ],
        )

        assert [line.product_id for line in result.items] == [prod_valid.id]
        # 2 * 80_000 base = 160_000 + 5% (8_000) = 168_000
        assert result.subtotal_minor == 168_000
        assert len(result.warnings) == 3


def test_legacy_v1_crypto_payload_is_rejected() -> None:
    """Owner approved dropping legacy v1 encrypted payout data."""
    v1_stored = _make_legacy_v1_stored({"accounts": [{"accountNumber": "0911223344"}]})
    with pytest.raises(ValidationAppError):
        decrypt_sensitive_dict(v1_stored)


def test_alembic_config_emits_no_path_separator_deprecation_warning() -> None:
    """Low #2: loading backend/alembic.ini + ScriptDirectory must emit no path_separator warning."""
    alembic_ini = Path(__file__).resolve().parents[2] / "alembic.ini"
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        cfg = Config(str(alembic_ini))
        cfg.set_main_option("script_location", str(alembic_ini.parent / "alembic"))
        ScriptDirectory.from_config(cfg)
    deprecations = [str(w.message) for w in caught if issubclass(w.category, DeprecationWarning)]
    assert not any("path_separator" in msg for msg in deprecations)

"""Fail-before / pass-after regression tests for Batch 2 security fixes."""

from collections.abc import Generator

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.rate_limit import reset_rate_limits
from app.core.security import hash_password
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base, Category, Product, Review, SellerProfile, User
from app.models.enums import ProductStatus, ReviewStatus, Role, SellerStatus
from app.services import settings as settings_service
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def batch2_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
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

    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_local)

    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as client:
        yield client, session_local

    engine.dispose()
    reset_rate_limits()
    invalidate_settings_cache()


@pytest.mark.parametrize("env_name", ["development", "staging", "production"])
def test_csrf_enforced_in_all_environments_except_test(
    batch2_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
    env_name: str,
) -> None:
    """Critical #5: unsafe requests without Origin/CSRF must fail outside APP_ENV=test."""
    client, _ = batch2_env
    monkeypatch.setenv("APP_ENV", env_name)
    get_settings.cache_clear()
    try:
        # Missing Origin header on unsafe POST -> blocked
        no_origin = client.post(
            "/api/v1/auth/login",
            json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
        )
        assert no_origin.status_code == 403
        assert no_origin.json()["error"]["code"] == "CSRF_FAILED"

        # Valid Origin header without double-submit CSRF cookie/header -> blocked
        no_csrf_token = client.post(
            "/api/v1/auth/login",
            json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
            headers={"Origin": get_settings().frontend_url},
        )
        assert no_csrf_token.status_code == 403
        assert no_csrf_token.json()["error"]["code"] == "CSRF_FAILED"

        # Valid Origin + matching double-submit CSRF cookie & header -> allowed
        csrf_res = client.get("/api/v1/auth/csrf")
        csrf_token = csrf_res.json()["csrfToken"]
        client.cookies.set(get_settings().csrf_cookie_name, csrf_token)
        allowed = client.post(
            "/api/v1/auth/login",
            json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
            headers={
                "Origin": get_settings().frontend_url,
                "X-CSRF-Token": csrf_token,
            },
        )
        assert allowed.status_code == 200
    finally:
        get_settings.cache_clear()


def test_unpublished_product_reviews_not_exposed_publicly(
    batch2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """High #9: reviews for PAUSED/DRAFT/REJECTED products must not be publicly readable."""
    client, session_local = batch2_env

    with session_local() as db:
        seller_user = User(
            name="Paused Seller",
            email="paused-seller@example.com",
            password_hash=hash_password("SellerPass!2026"),
            role=Role.SELLER,
        )
        buyer_user = User(
            name="Review Buyer",
            email="review-buyer@example.com",
            password_hash=hash_password("BuyerPass!2026"),
            role=Role.CUSTOMER,
        )
        db.add_all([seller_user, buyer_user])
        db.flush()

        seller = SellerProfile(
            user_id=seller_user.id,
            shop_name="Paused Craft Studio",
            slug="paused-craft-studio",
            city="Addis Ababa",
            status=SellerStatus.APPROVED,
        )
        category = db.execute(sa.select(Category).limit(1)).scalar_one()
        db.add(seller)
        db.flush()

        product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Paused Clay Bowl",
            slug="paused-clay-bowl",
            description="Handcrafted Ethiopian clay bowl currently paused.",
            price_minor=50_000,
            stock=3,
            status=ProductStatus.PAUSED,
        )
        db.add(product)
        db.flush()

        from app.models import Order, OrderItem

        order = Order(
            order_number="EM-261207-REV001",
            customer_id=buyer_user.id,
            subtotal_minor=50_000,
            delivery_fee_minor=0,
            total_minor=50_000,
            shipping_address={"city": "Addis Ababa"},
        )
        db.add(order)
        db.flush()
        order_item = OrderItem(
            order_id=order.id,
            product_id=product.id,
            seller_id=seller.id,
            title_snapshot=product.title,
            unit_price_minor=50_000,
            quantity=1,
        )
        db.add(order_item)
        db.flush()

        review = Review(
            order_item_id=order_item.id,
            customer_id=buyer_user.id,
            product_id=product.id,
            seller_id=seller.id,
            product_stars=5,
            body="Great piece before it was paused.",
            status=ReviewStatus.VISIBLE,
        )
        db.add(review)
        db.commit()

    res = client.get("/api/v1/products/paused-clay-bowl/reviews")
    assert res.status_code == 404


def test_seller_document_upload_allows_10mb_while_images_stay_5mb(
    batch2_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Medium #1: seller documents allow up to 10 MB; images enforce 5 MB."""
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    try:
        client, _ = batch2_env
        login = client.post(
            "/api/v1/auth/login",
            json={"email": "seller@enkumade.et", "password": "SellerPass!2026"},
        )
        assert login.status_code == 200

        # 6 MB seller verification PDF should succeed under 10 MB limit
        doc_6mb = client.post(
            "/api/v1/uploads/sign",
            json={
                "purpose": "seller_document",
                "contentType": "application/pdf",
                "sizeBytes": 6 * 1024 * 1024,
            },
        )
        assert doc_6mb.status_code == 200, doc_6mb.text

        # 11 MB seller verification PDF should be rejected
        doc_11mb = client.post(
            "/api/v1/uploads/sign",
            json={
                "purpose": "seller_document",
                "contentType": "application/pdf",
                "sizeBytes": 11 * 1024 * 1024,
            },
        )
        assert doc_11mb.status_code == 422
        assert doc_11mb.json()["error"]["code"] == "FILE_TOO_LARGE"

        # 6 MB product image should still be rejected under 5 MB image limit
        img_6mb = client.post(
            "/api/v1/uploads/sign",
            json={
                "purpose": "product_image",
                "contentType": "image/png",
                "sizeBytes": 6 * 1024 * 1024,
            },
        )
        assert img_6mb.status_code == 422
        assert img_6mb.json()["error"]["code"] == "FILE_TOO_LARGE"
    finally:
        get_settings.cache_clear()


def test_confirmed_password_min8_and_email_verification_default_false(
    batch2_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """High #7: owner confirmed 8-char password min & requireVerifiedEmailForCheckout=False."""
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    try:
        client, session_local = batch2_env
        with session_local() as db:
            assert (
                settings_service.get_setting_value(db, "auth.requireVerifiedEmailForCheckout")
                is False
            )

        too_short = client.post(
            "/api/v1/auth/register",
            json={"name": "Short Pass", "email": "short@example.com", "password": "Abcdef7"},
        )
        assert too_short.status_code == 422

        valid_8 = client.post(
            "/api/v1/auth/register",
            json={"name": "Eight Pass", "email": "eight8@example.com", "password": "Abcdefg8"},
        )
        assert valid_8.status_code == 201
    finally:
        get_settings.cache_clear()


def test_public_review_listings_use_sql_aggregates_and_limit_offset(
    batch2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """High #9: public product/artisan review listings must use SQL COUNT/AVG and LIMIT/OFFSET."""
    _, session_local = batch2_env

    with session_local() as db:
        seller = db.execute(
            sa.select(SellerProfile).where(SellerProfile.slug == "selam-weaving-studio")
        ).scalar_one()
        category = db.execute(sa.select(Category).limit(1)).scalar_one()
        product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Paginated Clay Pot",
            slug="paginated-clay-pot",
            description="Hand-burnished pot used for review pagination test.",
            price_minor=75_000,
            stock=10,
            status=ProductStatus.PUBLISHED,
        )
        db.add(product)
        db.flush()

        from app.models import Order, OrderItem
        from app.services.reviews import (
            list_public_reviews_for_artisan,
            list_public_reviews_for_product,
        )

        # Create 5 distinct buyers/orders/reviews for the same product
        for idx in range(5):
            buyer = User(
                name=f"Reviewer {idx}",
                email=f"reviewer{idx}@example.com",
                password_hash=hash_password("BuyerPass!2026"),
                role=Role.CUSTOMER,
            )
            db.add(buyer)
            db.flush()

            order = Order(
                order_number=f"EM-261208-REV{idx:03d}",
                customer_id=buyer.id,
                subtotal_minor=product.price_minor,
                delivery_fee_minor=0,
                total_minor=product.price_minor,
                shipping_address={"city": "Addis Ababa"},
            )
            db.add(order)
            db.flush()

            order_item = OrderItem(
                order_id=order.id,
                product_id=product.id,
                seller_id=seller.id,
                title_snapshot=product.title,
                unit_price_minor=product.price_minor,
                quantity=1,
            )
            db.add(order_item)
            db.flush()

            db.add(
                Review(
                    order_item_id=order_item.id,
                    customer_id=buyer.id,
                    product_id=product.id,
                    seller_id=seller.id,
                    product_stars=(idx % 5) + 1,
                    body=f"Review body {idx}",
                    status=ReviewStatus.VISIBLE,
                )
            )
        db.commit()

        product_slug = product.slug
        seller_slug = seller.slug

        queries: list[str] = []

        def _capture_sql(
            _conn: object,
            _cursor: object,
            statement: str,
            _parameters: object,
            _context: object,
            _executemany: bool,
        ) -> None:
            queries.append(statement.upper())

        engine = db.get_bind()
        sa.event.listen(engine, "before_cursor_execute", _capture_sql)
        try:
            prod_page = list_public_reviews_for_product(db, product_slug, page=2, page_size=2)
            assert prod_page.total == 5
            assert prod_page.rating_count == 5
            assert prod_page.rating_avg == 3.0
            assert len(prod_page.items) == 2

            assert any("COUNT(" in q and "AVG(" in q for q in queries)
            assert any("FROM REVIEWS" in q and "LIMIT" in q and "OFFSET" in q for q in queries)

            queries.clear()
            art_page = list_public_reviews_for_artisan(db, seller_slug, page=1, page_size=2)
            assert art_page.total == 5
            assert art_page.rating_count == 5
            assert art_page.rating_avg == 3.0
            assert len(art_page.items) == 2

            assert any("COUNT(" in q and "AVG(" in q for q in queries)
            assert any("FROM REVIEWS" in q and "LIMIT" in q and "OFFSET" in q for q in queries)
        finally:
            sa.event.remove(engine, "before_cursor_execute", _capture_sql)

"""Fail-before / pass-after regression tests for Batch 5 backend fixes."""

from collections.abc import Generator

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.core.security import hash_password
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import (
    Base,
    Category,
    Order,
    OrderItem,
    Payment,
    Product,
    SellerDocument,
    SellerProfile,
    User,
)
from app.models.enums import (
    OrderStatus,
    PaymentStatus,
    ProductStatus,
    Role,
    SellerStatus,
    UserStatus,
)
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def batch5_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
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


def _login(client: TestClient, email: str, password: str) -> None:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def test_seller_resubmit_reuses_existing_documents_when_none_uploaded(
    batch5_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_local = batch5_env

    with session_local() as db:
        category = db.execute(sa.select(Category)).scalars().first()
        assert category is not None
        cat_id = category.id

        applicant = User(
            name="Resubmit Artisan",
            email="resubmit@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        new_user = User(
            name="Brand New Applicant",
            email="brandnew@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        db.add_all([applicant, new_user])
        db.flush()

        profile = SellerProfile(
            user_id=applicant.id,
            shop_name="Addis Loom Craft",
            slug="addis-loom-craft",
            bio="Traditional handwoven cotton scarves made in Addis Ababa.",
            city="Addis Ababa",
            status=SellerStatus.NEEDS_INFO,
            status_reason="Please clarify studio bio.",
            categories=[category],
        )
        db.add(profile)
        db.flush()
        db.add(
            SellerDocument(
                seller_id=profile.id,
                kind="ID",
                file_key=f"seller-docs/{applicant.id}/existing-id.pdf",
            )
        )
        db.commit()
        applicant_id = applicant.id

    # New applicant without documents must still be rejected
    _login(client, "brandnew@example.com", "StrongPass123")
    res_new = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Fresh Studio",
            "city": "Hawassa",
            "bio": "Handcrafted pottery from southern Ethiopia.",
            "categoryIds": [cat_id],
            "documents": [],
        },
    )
    assert res_new.status_code == 422

    # Returning applicant (NEEDS_INFO) resubmitting with documents=[] reuses existing doc
    _login(client, "resubmit@example.com", "StrongPass123")
    res_reuse = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Addis Loom Craft",
            "city": "Addis Ababa",
            "bio": "Updated studio bio explaining traditional weaving heritage.",
            "categoryIds": [cat_id],
            "documents": [],
        },
    )
    assert res_reuse.status_code == 201, res_reuse.text
    payload = res_reuse.json()
    assert payload["status"] == "PENDING"
    assert payload["documentCount"] == 1

    with session_local() as db:
        docs = list(
            db.execute(
                sa.select(SellerDocument)
                .join(SellerProfile, SellerDocument.seller_id == SellerProfile.id)
                .where(SellerProfile.user_id == applicant_id)
            )
            .scalars()
            .all()
        )
        assert len(docs) == 1
        assert docs[0].file_key == f"seller-docs/{applicant_id}/existing-id.pdf"


def test_order_detail_exposes_actual_payment_provider(
    batch5_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_local = batch5_env

    with session_local() as db:
        category = db.execute(sa.select(Category)).scalars().first()
        assert category is not None

        seller_user = User(
            name="Seller One",
            email="seller1@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.SELLER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        buyer = User(
            name="Buyer One",
            email="buyer1@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        db.add_all([seller_user, buyer])
        db.flush()

        seller = SellerProfile(
            user_id=seller_user.id,
            shop_name="Gondar Silver",
            slug="gondar-silver",
            bio="Silver craft studio",
            city="Gondar",
            status=SellerStatus.APPROVED,
            categories=[category],
        )
        db.add(seller)
        db.flush()

        product = Product(
            seller_id=seller.id,
            category_id=category.id,
            title="Silver Filigree Ring",
            slug="silver-filigree-ring",
            description="Handcrafted silver filigree ring from Gondar.",
            price_minor=150000,
            stock=5,
            status=ProductStatus.PUBLISHED,
        )
        db.add(product)
        db.flush()

        order = Order(
            order_number="ENK-BATCH5-001",
            customer_id=buyer.id,
            status=OrderStatus.PENDING_PAYMENT,
            payment_status=PaymentStatus.INITIATED,
            subtotal_minor=150000,
            delivery_fee_minor=15000,
            total_minor=165000,
            shipping_address={"fullName": "Buyer One", "city": "Addis Ababa"},
        )
        db.add(order)
        db.flush()
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                seller_id=seller.id,
                title_snapshot=product.title,
                unit_price_minor=150000,
                quantity=1,
                platform_fee_minor=15000,
                initial_platform_fee_minor=15000,
            )
        )
        db.add(
            Payment(
                order_id=order.id,
                provider="chapa",
                tx_ref="enku-chapa-ref-001",
                amount_minor=165000,
                status=PaymentStatus.INITIATED,
            )
        )
        db.commit()
        order_id = order.id

    _login(client, "buyer1@example.com", "StrongPass123")
    res = client.get(f"/api/v1/account/orders/{order_id}")
    assert res.status_code == 200, res.text
    detail = res.json()
    assert detail["txRef"] == "enku-chapa-ref-001"
    assert detail["paymentProvider"] == "chapa"

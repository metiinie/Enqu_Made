"""End-to-end verification of clean zero-mock launch, mock-data purging, mock-payment cold-start
and production-flag resilience, and full cross-role Buyer -> Seller -> Admin integrations.
"""

from collections.abc import Generator
from pathlib import Path
from urllib.parse import urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.checkout as checkout_router_module
import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
from app.core.config import AppSettings
from app.core.rate_limit import reset_rate_limits
from app.db.seed import (
    purge_mock_data,
    seed_discovery_sample,
    seed_full_marketplace,
    seed_phase1,
)
from app.db.session import get_db, unit_of_work
from app.jobs import reconcile_payments
from app.main import create_app, validate_production_config
from app.models import (
    Base,
    Category,
    ContentPage,
    DeliveryZone,
    Order,
    Product,
    Review,
    SalesSummary,
    SellerBadge,
    SellerProfile,
    Setting,
    User,
)
from app.models.enums import Role
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.storage import LocalStorageAdapter, get_storage
from app.services.settings import invalidate_settings_cache

VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


@pytest.fixture()
def clean_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()

    isolated_storage = LocalStorageAdapter(root_dir=tmp_path / "storage")
    monkeypatch.setattr(local_storage_module, "local_storage", isolated_storage)
    monkeypatch.setattr(uploads_router_module, "local_storage", isolated_storage)

    engine = sa.create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @sa.event.listens_for(engine, "connect")
    def _enable_fk(dbapi_connection: object, _record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    session_factory = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    with session_factory() as db:
        seed_phase1(db, admin_only=True)
        addis_zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.like("Addis Ababa%"))
        ).scalar_one()
        addis_zone.fee_minor = 10_000  # ETB 100
        db.commit()

    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_factory)

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: isolated_storage

    with TestClient(app) as client:
        yield client, session_factory

    engine.dispose()
    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> None:
    reset_rate_limits()
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def _upload_blob(
    client: TestClient,
    *,
    purpose: str,
    content_type: str,
    data: bytes,
) -> dict[str, str]:
    sign_res = client.post(
        "/api/v1/uploads/sign",
        json={"purpose": purpose, "contentType": content_type, "sizeBytes": len(data)},
    )
    assert sign_res.status_code == 200, sign_res.text
    signed: dict[str, str] = sign_res.json()
    path = urlsplit(signed["uploadUrl"]).path
    put_res = client.put(path, content=data, headers={"Content-Type": content_type})
    assert put_res.status_code == 200, put_res.text
    return signed


def test_purge_mock_data_preserves_bootstrap_and_handles_orders_on_mock_products(
    clean_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = clean_env

    # Populate full demo marketplace plus a real registered user ordering a demo product
    with session_factory() as db:
        seed_phase1(db, admin_only=False)
        seed_discovery_sample(db)
        seed_full_marketplace(db)

    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Real Registered User",
            "email": "real.user@gmail.com",
            "password": "RealUserPass!2026",
        },
    )
    assert reg_res.status_code == 201
    prods = client.get("/api/v1/products").json()["items"]
    assert len(prods) >= 10
    demo_product_id = prods[0]["id"]

    client.put(f"/api/v1/cart/items/{demo_product_id}", json={"quantity": 1})
    addr_res = client.post(
        "/api/v1/account/addresses",
        json={
            "label": "Home",
            "fullName": "Real Registered User",
            "phone": "+251911009988",
            "city": "Addis Ababa",
            "line1": "Kazanchis Street 12",
            "isDefault": True,
        },
    )
    assert addr_res.status_code == 201
    chk_res = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_res.json()["id"], "idempotencyKey": "purge-test-idem-1"},
    )
    assert chk_res.status_code == 201
    client.post("/api/v1/auth/logout")

    # 1. Selective mock purge removes all seeded mock users/sellers/products/orders cleanly
    with session_factory() as db:
        selective = purge_mock_data(db, purge_all_non_admin=False)
        assert selective["purged_sellers"] == 4
        assert selective["purged_products"] >= 20
        assert selective["purged_orders"] >= 7
        remaining_emails = {u.email for u in db.scalars(sa.select(User)).all()}
        assert "admin@enkumade.et" in remaining_emails
        assert "real.user@gmail.com" in remaining_emails
        assert "seller@enkumade.et" not in remaining_emails
        assert "customer@enkumade.et" not in remaining_emails
        assert db.scalar(sa.select(sa.func.count()).select_from(Product)) == 0
        assert db.scalar(sa.select(sa.func.count()).select_from(Order)) == 0

    # 2. Full reset-to-bootstrap leaves only ADMIN + core bootstrap config
    with session_factory() as db:
        purge_mock_data(db, purge_all_non_admin=True)
        users_left = list(db.scalars(sa.select(User)).all())
        assert len(users_left) == 1
        assert users_left[0].role == Role.ADMIN
        assert db.scalar(sa.select(sa.func.count()).select_from(Category)) == 6
        assert int(db.scalar(sa.select(sa.func.count()).select_from(Setting)) or 0) >= 27
        assert db.scalar(sa.select(sa.func.count()).select_from(DeliveryZone)) == 2
        assert db.scalar(sa.select(sa.func.count()).select_from(ContentPage)) == 8
        assert db.scalar(sa.select(sa.func.count()).select_from(SellerProfile)) == 0
        assert db.scalar(sa.select(sa.func.count()).select_from(Product)) == 0
        assert db.scalar(sa.select(sa.func.count()).select_from(Order)) == 0
        assert db.scalar(sa.select(sa.func.count()).select_from(Review)) == 0
        assert db.scalar(sa.select(sa.func.count()).select_from(SalesSummary)) == 0
        assert db.scalar(sa.select(sa.func.count()).select_from(SellerBadge)) == 0

    # Public endpoints return clean empty states
    assert client.get("/api/v1/products").json()["items"] == []
    assert client.get("/api/v1/artisans").json() == []
    assert client.get("/api/v1/leaderboard").json()["entries"] == []
    homepage = client.get("/api/v1/homepage").json()
    assert homepage["featuredProducts"] == []
    assert homepage["newArrivals"] == []
    assert homepage["bestSellingArtisans"] == []
    assert homepage["featuredArtisans"] == []
    assert homepage["newArtisans"] == []


def test_real_user_admin_seller_buyer_and_mock_payment_integrations(
    clean_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, session_factory = clean_env

    # Production config guard allows mock payment ONLY when ALLOW_MOCK_PAYMENT_IN_PRODUCTION=true
    validate_production_config(
        AppSettings(
            app_env="production",
            secret_key="prod-secret-key-long-1234",
            cron_secret="prod-cron-secret-long-1234",
            encryption_key="prod-enc-key-long-1234",
            payment_provider="mock",
            allow_mock_payment_in_production=True,
        )
    )

    cats = client.get("/api/v1/categories").json()
    jewellery_id = next(c["id"] for c in cats if c["slug"] == "jewellery")

    # 1. Real user registers and applies to become a Seller
    reg_seller = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Tigist Filigree Maker",
            "email": "tigist.artisan@gmail.com",
            "phone": "0911334455",
            "password": "TigistStrong!2026",
        },
    )
    assert reg_seller.status_code == 201
    seller_user_id = reg_seller.json()["id"]

    doc = _upload_blob(
        client,
        purpose="seller_document",
        content_type="application/pdf",
        data=VALID_PDF_BYTES,
    )
    apply_res = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Tigist Axum Silver",
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Handcrafted sterling silver crosses and filigree earrings.",
            "categoryIds": [jewellery_id],
            "documents": [{"kind": "ID", "fileKey": doc["fileKey"]}],
        },
    )
    assert apply_res.status_code == 201
    seller_id = apply_res.json()["id"]
    seller_slug = apply_res.json()["slug"]
    client.post("/api/v1/auth/logout")

    # 2. Admin searches seller by applicant email & name, inspects signed doc URL, and approves
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    by_email = client.get("/api/v1/admin/sellers?q=tigist.artisan@gmail.com").json()
    assert by_email["total"] == 1
    assert by_email["items"][0]["id"] == seller_id

    by_owner = client.get("/api/v1/admin/sellers?q=Filigree Maker").json()
    assert by_owner["total"] == 1

    doc_id = by_email["items"][0]["documents"][0]["id"]
    signed_doc_res = client.get(f"/api/v1/admin/sellers/{seller_id}/documents/{doc_id}/url")
    assert signed_doc_res.status_code == 200
    assert "signedUrl" in signed_doc_res.json()

    approve_res = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "APPROVE"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "APPROVED"
    client.post("/api/v1/auth/logout")

    # 3. Newly approved Seller configures payout account & publishes Jewellery item
    _login(client, "tigist.artisan@gmail.com", "TigistStrong!2026")
    me_seller = client.get("/api/v1/auth/me").json()
    assert me_seller["role"] == "SELLER"

    payout_acct = client.post(
        "/api/v1/seller/payout-accounts",
        json={
            "label": "Studio CBE",
            "method": "BANK_TRANSFER",
            "bankOrProvider": "Commercial Bank of Ethiopia",
            "accountName": "Tigist Filigree Maker",
            "accountNumber": "100055667788",
            "isDefault": True,
        },
    )
    assert payout_acct.status_code == 201

    img = _upload_blob(
        client,
        purpose="product_image",
        content_type="image/png",
        data=VALID_PNG_BYTES,
    )
    created_prod = client.post(
        "/api/v1/seller/products",
        json={
            "categoryId": jewellery_id,
            "title": "Axum Silver Cross Pendant",
            "description": "Hand-pierced Ethiopian sterling silver pendant on cotton cord.",
            "materials": "925 Sterling Silver",
            "priceMinor": 220_000,  # ETB 2,200
            "stock": 4,
            "images": [{"url": img["publicUrl"], "alt": "Silver cross pendant"}],
        },
    )
    assert created_prod.status_code == 201
    product_id = created_prod.json()["id"]
    product_slug = created_prod.json()["slug"]

    pub_res = client.post(f"/api/v1/seller/products/{product_id}/publish")
    assert pub_res.status_code == 200
    assert pub_res.json()["status"] == "PENDING_REVIEW"
    client.post("/api/v1/auth/logout")

    # 4. Admin searches product by studio name & category name and approves it
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    prod_by_shop = client.get("/api/v1/admin/products?q=Tigist Axum Silver").json()
    assert prod_by_shop["total"] == 1
    prod_by_cat = client.get("/api/v1/admin/products?q=Jewellery").json()
    assert prod_by_cat["total"] == 1

    mod_res = client.post(
        f"/api/v1/admin/products/{product_id}/moderation",
        json={"decision": "APPROVE"},
    )
    assert mod_res.status_code == 200
    assert mod_res.json()["status"] == "PUBLISHED"
    client.post("/api/v1/auth/logout")

    # Product is immediately visible on Buyer shop, artisan profile, and discover endpoints
    shop_items = client.get("/api/v1/products?category=jewellery").json()["items"]
    assert len(shop_items) == 1
    assert shop_items[0]["id"] == product_id

    # 5. Real Buyer registers, sends enquiry, wishlists, checks out, and completes Mock Payment
    # even after simulated backend cold-start AND under production ALLOW_MOCK_PAYMENT_IN_PRODUCTION
    reg_buyer = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Yonas Real Buyer",
            "email": "yonas.buyer@gmail.com",
            "phone": "0922445566",
            "password": "YonasStrong!2026",
        },
    )
    assert reg_buyer.status_code == 201

    enq_res = client.post(
        f"/api/v1/artisans/{seller_slug}/enquiries",
        json={
            "name": "Yonas Real Buyer",
            "email": "yonas.buyer@gmail.com",
            "message": "Can this pendant be paired with a 50cm chain?",
        },
    )
    assert enq_res.status_code == 201
    enquiry_id = enq_res.json()["id"]

    assert client.post(f"/api/v1/account/wishlist/{product_id}").status_code == 204
    assert len(client.get("/api/v1/account/wishlist").json()) == 1

    merge_res = client.post(
        "/api/v1/cart/merge",
        json={"items": [{"productId": product_id, "quantity": 1}]},
    )
    assert merge_res.status_code == 200

    addr_res = client.post(
        "/api/v1/account/addresses",
        json={
            "label": "Home",
            "fullName": "Yonas Real Buyer",
            "phone": "0922445566",
            "city": "Addis Ababa",
            "subCity": "Kirkos",
            "line1": "Meskel Flower Road 8",
            "isDefault": True,
        },
    )
    assert addr_res.status_code == 201
    address_id = addr_res.json()["id"]

    quote_res = client.post("/api/v1/checkout/quote", json={"addressId": address_id})
    assert quote_res.status_code == 200
    # 220_000 base + 5% (11_000) = 231_000 + 10_000 delivery = 241_000
    assert quote_res.json()["totalMinor"] == 241_000

    chk_res = client.post(
        "/api/v1/checkout",
        json={"addressId": address_id, "idempotencyKey": "real-launch-idem-1"},
    )
    assert chk_res.status_code == 201
    order_id = chk_res.json()["order"]["id"]
    order_item_id = chk_res.json()["order"]["items"][0]["id"]
    tx_ref = chk_res.json()["txRef"]

    # Simulate backend process restart wiping in-memory mock records
    mock_payment_provider.clear()

    # Initial /checkout/verify on /checkout/result must keep order PENDING_PAYMENT (not FAILED!)
    verify_pending = client.post("/api/v1/checkout/verify", json={"txRef": tx_ref})
    assert verify_pending.status_code == 200
    assert verify_pending.json()["status"] == "PENDING_PAYMENT"

    # Background reconcile_payments after another restart must also keep order PENDING_PAYMENT
    mock_payment_provider.clear()
    with session_factory() as db:
        reconcile_payments.run_job(db)
    still_pending = client.get(f"/api/v1/account/orders/{order_id}").json()
    assert still_pending["status"] == "PENDING_PAYMENT"

    # Simulate production mode with ALLOW_MOCK_PAYMENT_IN_PRODUCTION=true and cold-start memory
    mock_payment_provider.clear()
    monkeypatch.setattr(
        checkout_router_module,
        "get_settings",
        lambda: AppSettings(
            app_env="production",
            payment_provider="mock",
            allow_mock_payment_in_production=True,
        ),
    )
    paid_res = client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": tx_ref, "outcome": "SUCCESS"},
    )
    assert paid_res.status_code == 200, paid_res.text
    assert paid_res.json()["status"] == "PAID"
    assert paid_res.json()["paymentStatus"] == "SUCCESS"
    assert client.get("/api/v1/cart").json()["items"] == []
    client.post("/api/v1/auth/logout")

    # 6. Seller replies to enquiry & fulfils order to DELIVERED
    _login(client, "tigist.artisan@gmail.com", "TigistStrong!2026")
    enq_reply = client.post(
        f"/api/v1/seller/enquiries/{enquiry_id}/reply",
        json={"reply": "Yes! We include a 50cm braided cord on request."},
    )
    assert enq_reply.status_code == 200
    assert enq_reply.json()["status"] == "ANSWERED"

    for next_state in ("ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"):
        step_res = client.post(
            f"/api/v1/seller/orders/{order_id}/items/{order_item_id}/status",
            json={
                "status": next_state,
                "trackingRef": "ADDIS-COURIER-77" if next_state == "DISPATCHED" else None,
            },
        )
        assert step_res.status_code == 200
    assert step_res.json()["orderStatus"] == "COMPLETED"
    client.post("/api/v1/auth/logout")

    # 7. Buyer posts verified review; Seller replies; public reviews reflect reply immediately
    _login(client, "yonas.buyer@gmail.com", "YonasStrong!2026")
    rev_res = client.post(
        "/api/v1/reviews",
        json={
            "orderItemId": order_item_id,
            "productStars": 5,
            "sellerStars": 5,
            "body": "Crisp Axumite silverwork and fast delivery.",
        },
    )
    assert rev_res.status_code == 201
    review_id = rev_res.json()["id"]

    # Buyer requests a minor ETB 200 partial refund
    refund_req = client.post(
        f"/api/v1/account/orders/{order_id}/items/{order_item_id}/refund-request",
        json={
            "amountMinor": 20_000,
            "reasonCode": "OTHER",
            "note": "Cord clasp replacement agreed with studio",
        },
    )
    assert refund_req.status_code == 201
    refund_id = refund_req.json()["id"]
    client.post("/api/v1/auth/logout")

    _login(client, "tigist.artisan@gmail.com", "TigistStrong!2026")
    rep_res = client.post(
        f"/api/v1/seller/reviews/{review_id}/reply",
        json={"reply": "Thank you Yonas! Honoured to craft this piece for you."},
    )
    assert rep_res.status_code == 200
    client.post("/api/v1/auth/logout")

    pub_revs = client.get(f"/api/v1/products/{product_slug}/reviews").json()
    assert pub_revs["items"][0]["sellerResponse"].startswith("Thank you Yonas!")

    # 8. Admin searches order by buyer email, approves refund, tests user suspension rank sync,
    # and records manual payout settlement
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    ord_search = client.get("/api/v1/admin/orders?q=yonas.buyer@gmail.com").json()
    assert ord_search["total"] == 1
    assert ord_search["items"][0]["id"] == order_id

    ref_decide = client.post(
        f"/api/v1/admin/refunds/{refund_id}/decision",
        json={"decision": "APPROVE", "reason": "Approved partial refund", "restock": False},
    )
    assert ref_decide.status_code == 200
    assert ref_decide.json()["status"] == "PROCESSED"

    # Leaderboard currently ranks Tigist #1
    assert client.get("/api/v1/leaderboard?period=ALL_TIME").json()["entries"][0]["rank"] == 1

    # Suspending seller user immediately purges them from leaderboard summaries
    susp_res = client.patch(
        f"/api/v1/admin/users/{seller_user_id}/status",
        json={"status": "SUSPENDED", "reason": "Routine compliance check"},
    )
    assert susp_res.status_code == 200
    assert client.get("/api/v1/leaderboard?period=ALL_TIME").json()["entries"] == []

    # Reactivating seller user immediately restores rank #1
    act_res = client.patch(
        f"/api/v1/admin/users/{seller_user_id}/status",
        json={"status": "ACTIVE"},
    )
    assert act_res.status_code == 200
    assert client.get("/api/v1/leaderboard?period=ALL_TIME").json()["entries"][0]["rank"] == 1

    # Set payout holdDays=0 so freshly delivered order is immediately payable and settle payout
    assert (
        client.put("/api/v1/admin/settings/payouts.holdDays", json={"value": 0}).status_code == 200
    )
    payout_create = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": seller_id,
            "method": "CBE Bank Transfer",
            "reference": "CBE-REAL-001",
            "markPaid": True,
        },
    )
    assert payout_create.status_code == 201, payout_create.text
    assert payout_create.json()["status"] == "PAID"
    # 231_000 buyer gross - 20_000 refund = 211_000;
    # retained fee = round_half_up(11_000 * 211_000 / 231_000) = 10_048 -> payout 200_952
    assert payout_create.json()["amountMinor"] == 200_952
    client.post("/api/v1/auth/logout")

    # Seller sees settled payout and 0 remaining available balance
    _login(client, "tigist.artisan@gmail.com", "TigistStrong!2026")
    seller_payouts = client.get("/api/v1/seller/payouts").json()
    assert len(seller_payouts) == 1
    assert seller_payouts[0]["reference"] == "CBE-REAL-001"
    seller_dash = client.get("/api/v1/seller/dashboard").json()
    assert seller_dash["paidPayoutsMinor"] == 200_952
    assert seller_dash["availableBalanceMinor"] == 0

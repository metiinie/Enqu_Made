"""Production critical-path & failure-mode integration suite across Buyer, Seller, and Admin.

Covers:
1. Multi-seller `SELLER`-mode checkout -> cold-start mock payment -> Seller 1 delivers while
   Seller 2 expires via 48h `expire-unaccepted` SLA cron -> exact per-shipment delivery-fee
   attribution (Seller 2's delivery-fee refund never wipes out Seller 1's earned delivery fee!)
   -> Admin payout settlement -> post-payout partial refund negative `ADJUSTMENT` carry-forward.
2. Last-unit stock contention (`STOCK_INSUFFICIENT`), unpaid reservation expiry cron restock,
   late payment rejection + anomaly audit (`ORDER_NOT_PAYABLE`), and paid pre-acceptance
   buyer cancellation with full item + delivery-fee refund reconciliation.
3. Production security perimeter (`APP_ENV=production` + `ALLOW_MOCK_PAYMENT_IN_PRODUCTION=true`):
   trailing-slash `CORS_ORIGINS` normalization, double-submit CSRF + `Origin` + `Sec-Fetch-Site`,
   cross-tenant `404` isolation, session revocation on user suspension, and all 6 `X-Cron-Secret`
   cron endpoints.
"""

from collections.abc import Generator
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
from app.core.config import AppSettings, get_settings
from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import AuditLog, Base, Category, DeliveryZone, Order, Product, Shipment
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.storage import LocalStorageAdapter, get_storage
from app.services.settings import invalidate_settings_cache

VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
ADMIN_EMAIL = "admin@enkumade.et"
ADMIN_PASSWORD = "AdminPass!2026"


@pytest.fixture()
def prod_sim_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    monkeypatch.setenv("ADMIN_SEED_EMAIL", ADMIN_EMAIL)
    monkeypatch.setenv("ADMIN_SEED_PASSWORD", ADMIN_PASSWORD)
    get_settings.cache_clear()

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
        addis_zone.fee_minor = 10_000  # ETB 100.00 per seller shipment
        db.commit()

    invalidate_settings_cache()
    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_factory)

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: isolated_storage

    with TestClient(app) as client:
        _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
        for key, val in [
            ("payouts.holdDays", 0),
            ("ranking.holdDays", 0),
            ("delivery.mode", "SELLER"),
            ("fees.commissionBps", 1000),  # 10% platform commission
            ("moderation.productsRequireReview", False),
        ]:
            set_res = client.put(f"/api/v1/admin/settings/{key}", json={"value": val})
            assert set_res.status_code == 200, set_res.text
        client.post("/api/v1/auth/logout")
        yield client, session_factory

    engine.dispose()
    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()
    get_settings.cache_clear()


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


def _register_and_upload_seller(
    client: TestClient,
    session_factory: sessionmaker[Session],
    *,
    name: str,
    email: str,
    phone: str,
    shop_name: str,
    category_slug: str,
    product_title: str,
    price_minor: int,
    stock: int,
) -> tuple[str, str, str]:
    """Register user, submit seller application, approve as admin, and publish one product."""
    reset_rate_limits()
    reg = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "CraftPassword99!", "phone": phone},
    )
    assert reg.status_code == 201, reg.text
    user_id = reg.json()["id"]

    with session_factory() as db:
        cat_id = db.execute(
            sa.select(Category.id).where(Category.slug == category_slug)
        ).scalar_one()

    doc = _upload_blob(
        client,
        purpose="seller_document",
        content_type="application/pdf",
        data=VALID_PDF_BYTES,
    )

    apply_res = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": shop_name,
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Handcrafted Ethiopian artisan workshop with verified studio.",
            "categoryIds": [cat_id],
            "documents": [{"kind": "ID", "fileKey": doc["fileKey"]}],
        },
    )
    assert apply_res.status_code == 201, apply_res.text
    seller_id = apply_res.json()["id"]

    _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    approve = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "APPROVE"},
    )
    assert approve.status_code == 200, approve.text

    _login(client, email, "CraftPassword99!")
    img = _upload_blob(
        client,
        purpose="product_image",
        content_type="image/png",
        data=VALID_PNG_BYTES,
    )

    create_prod = client.post(
        "/api/v1/seller/products",
        json={
            "title": product_title,
            "categoryId": cat_id,
            "description": "Authentic handmade Ethiopian craft piece ready for dispatch.",
            "priceMinor": price_minor,
            "stock": stock,
            "images": [{"url": img["publicUrl"], "alt": product_title}],
        },
    )
    assert create_prod.status_code == 201, create_prod.text
    product_id = create_prod.json()["id"]

    pub = client.post(f"/api/v1/seller/products/{product_id}/publish")
    assert pub.status_code == 200, pub.text
    assert pub.json()["status"] == "PUBLISHED"
    return user_id, seller_id, product_id


def test_multi_seller_partial_sla_cancellation_delivery_fee_and_post_payout_refund_carryforward(
    prod_sim_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Tests multi-seller money, SLA, delivery-fee, and payout carry-forward."""
    client, session_factory = prod_sim_env

    _, seller1_id, prod1_id = _register_and_upload_seller(
        client,
        session_factory,
        name="Tigist Goldsmith",
        email="tigist.gold@example.com",
        phone="0911100001",
        shop_name="Tigist Filigree Studio",
        category_slug="jewellery",
        product_title="Axumite Silver Pendant",
        price_minor=200_000,  # ETB 2,000.00
        stock=3,
    )
    _, seller2_id, prod2_id = _register_and_upload_seller(
        client,
        session_factory,
        name="Dawit Potter",
        email="dawit.clay@example.com",
        phone="0911100002",
        shop_name="Dawit Highland Clay",
        category_slug="pottery",
        product_title="Hand-Burnished Jebena",
        price_minor=100_000,  # ETB 1,000.00
        stock=2,
    )

    # Cross-tenant isolation: Seller 2 cannot view or mutate Seller 1's product (must return 404)
    _login(client, "dawit.clay@example.com", "CraftPassword99!")
    assert client.get(f"/api/v1/seller/products/{prod1_id}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/seller/products/{prod1_id}",
            json={"title": "Hijack Attempt"},
        ).status_code
        == 404
    )

    # Self-purchase guard: Seller 1 cannot add or buy their own product
    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    self_cart = client.put(f"/api/v1/cart/items/{prod1_id}", json={"quantity": 1})
    assert self_cart.status_code == 409, self_cart.text
    assert self_cart.json()["error"]["code"] == "SELF_PURCHASE_BLOCKED"

    # Register real Buyer and buy from BOTH Seller 1 and Seller 2 in a single multi-seller order
    reset_rate_limits()
    reg_buyer = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Hanna Buyer",
            "email": "hanna.buyer@example.com",
            "password": "BuyerPassword99!",
            "phone": "0922300001",
        },
    )
    assert reg_buyer.status_code == 201
    addr_res = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Hanna Buyer",
            "phone": "0922300001",
            "city": "Addis Ababa",
            "subCity": "Bole",
            "line1": "Bole Atlas 19",
            "isDefault": True,
        },
    )
    assert addr_res.status_code == 201
    buyer_addr_id = addr_res.json()["id"]

    assert client.put(f"/api/v1/cart/items/{prod1_id}", json={"quantity": 1}).status_code == 200
    assert client.put(f"/api/v1/cart/items/{prod2_id}", json={"quantity": 1}).status_code == 200

    quote = client.post("/api/v1/checkout/quote", json={"addressId": buyer_addr_id})
    assert quote.status_code == 200, quote.text
    q_json = quote.json()
    assert q_json["shipmentCount"] == 2
    # 200_000 + 10% (220_000) and 100_000 + 10% (110_000) -> subtotal 330_000
    assert q_json["subtotalMinor"] == 330_000
    assert q_json["deliveryFeeMinor"] == 20_000  # 10,000 per seller shipment
    assert q_json["totalMinor"] == 350_000
    assert q_json["deliveryMode"] == "SELLER"

    checkout = client.post(
        "/api/v1/checkout",
        json={"addressId": buyer_addr_id, "idempotencyKey": "idem-multi-seller-001"},
    )
    assert checkout.status_code == 201, checkout.text
    order_id = checkout.json()["order"]["id"]
    tx_ref = checkout.json()["txRef"]

    # Simulate Render cold restart wiping in-memory mock provider state before mock-complete
    mock_payment_provider.clear()
    paid_res = client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": tx_ref, "outcome": "SUCCESS"},
    )
    assert paid_res.status_code == 200, paid_res.text
    assert paid_res.json()["status"] == "PAID"

    # Seller 1 delivers their shipment completely
    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    s1_detail = client.get(f"/api/v1/seller/orders/{order_id}")
    assert s1_detail.status_code == 200
    assert len(s1_detail.json()["items"]) == 1  # Seller 1 never sees Seller 2's items
    assert "email" not in {k.lower() for k in s1_detail.json()["shippingAddress"]}
    s1_item_id = s1_detail.json()["items"][0]["id"]

    for next_status in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        tr = client.post(
            f"/api/v1/seller/orders/{order_id}/items/{s1_item_id}/status",
            json={
                "status": next_status,
                "trackingRef": "ETH-COUR-771" if next_status == "DISPATCHED" else None,
            },
        )
        assert tr.status_code == 200, tr.text

    # Order is still PAID while Seller 2's shipment is PENDING
    assert tr.json()["orderStatus"] == "PAID"

    # Age Seller 2's shipment past the 48-hour acceptance SLA and run cron `expire-unaccepted`
    with session_factory() as db:
        s2_ship = db.execute(
            sa.select(Shipment).where(
                Shipment.order_id == order_id,
                Shipment.seller_id == seller2_id,
            )
        ).scalar_one()
        s2_ship.created_at = now_utc() - timedelta(hours=50)
        db.commit()

    cron_secret = get_settings().cron_secret
    sla_res = client.post(
        "/api/v1/cron/expire-unaccepted",
        headers={"X-Cron-Secret": cron_secret},
    )
    assert sla_res.status_code == 200, sla_res.text
    assert sla_res.json()["processed"] == 1

    # Verify Seller 2's stock was restored (1 -> 2) and Order reached COMPLETED!
    with session_factory() as db:
        p2 = db.get(Product, prod2_id)
        assert p2 is not None and p2.stock == 2
        ord_row = db.get(Order, order_id)
        assert ord_row is not None and str(ord_row.status) == "COMPLETED"

    # CRITICAL MONEY INVARIANT:
    # Seller 2's cancelled shipment triggered a 10,000 DELIVERY_FEE refund on `order_id`.
    # Seller 1's DELIVERED shipment must STILL earn its full 10,000 SELLER delivery fee!
    # Seller 1 buyer gross = 220,000, fee = 20,000 -> base net = 200,000 + 10,000 deliv = 210,000
    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    s1_dash = client.get("/api/v1/seller/dashboard")
    assert s1_dash.status_code == 200
    dash_json = s1_dash.json()
    assert dash_json["grossDeliveredSalesMinor"] == 220_000
    assert dash_json["platformFeesMinor"] == 20_000
    assert dash_json["deliveryFeesEarnedMinor"] == 10_000
    assert dash_json["estimatedNetEarningsMinor"] == 210_000
    assert dash_json["availableBalanceMinor"] == 210_000

    s1_order_after = client.get(f"/api/v1/seller/orders/{order_id}")
    assert s1_order_after.status_code == 200
    assert s1_order_after.json()["sellerDeliveryFeeMinor"] == 10_000
    assert s1_order_after.json()["sellerNetMinor"] == 210_000

    # Seller 2 earned 0
    _login(client, "dawit.clay@example.com", "CraftPassword99!")
    s2_dash = client.get("/api/v1/seller/dashboard")
    assert s2_dash.status_code == 200
    assert s2_dash.json()["estimatedNetEarningsMinor"] == 0
    assert s2_dash.json()["availableBalanceMinor"] == 0

    # Admin settles Seller 1's first payout (210,000 santim)
    _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    payout1 = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": seller1_id,
            "method": "Bank Transfer",
            "reference": "CBE-TX-0001",
            "markPaid": True,
        },
    )
    assert payout1.status_code == 201, payout1.text
    assert payout1.json()["amountMinor"] == 210_000
    assert payout1.json()["status"] == "PAID"

    # Post-payout partial refund on Seller 1's item (55,000 santim = 25% of 220,000):
    # Proportional retained fee drops 20,000 -> 15,000; new item net = 165,000 - 15,000 = 150,000.
    # Delta vs settled 200,000 = -50,000 santim negative carry-forward adjustment!
    _login(client, "hanna.buyer@example.com", "BuyerPassword99!")
    ref_req = client.post(
        f"/api/v1/account/orders/{order_id}/items/{s1_item_id}/refund-request",
        json={
            "reasonCode": "DAMAGED",
            "amountMinor": 55_000,
            "note": "Minor clasp scratch agreed for 25% partial refund",
        },
    )
    assert ref_req.status_code == 201, ref_req.text
    refund_id = ref_req.json()["id"]

    _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    decide = client.post(
        f"/api/v1/admin/refunds/{refund_id}/decision",
        json={"decision": "APPROVE", "reason": "Approved 25% partial refund", "restock": False},
    )
    assert decide.status_code == 200, decide.text
    assert decide.json()["status"] == "PROCESSED"

    # Buyer places a second order with Seller 1 (200,000 gross, 20,000 fee, 10,000 deliv = 190,000)
    _login(client, "hanna.buyer@example.com", "BuyerPassword99!")
    assert client.put(f"/api/v1/cart/items/{prod1_id}", json={"quantity": 1}).status_code == 200
    co2 = client.post(
        "/api/v1/checkout",
        json={"addressId": buyer_addr_id, "idempotencyKey": "idem-second-order-002"},
    )
    assert co2.status_code == 201, co2.text
    order2_id = co2.json()["order"]["id"]
    assert (
        client.post(
            "/api/v1/checkout/mock-complete",
            json={"txRef": co2.json()["txRef"], "outcome": "SUCCESS"},
        ).status_code
        == 200
    )

    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    s1_item2_id = client.get(f"/api/v1/seller/orders/{order2_id}").json()["items"][0]["id"]
    for st in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        assert (
            client.post(
                f"/api/v1/seller/orders/{order2_id}/items/{s1_item2_id}/status",
                json={"status": st, "trackingRef": "ETH-COUR-772" if st == "DISPATCHED" else None},
            ).status_code
            == 200
        )

    # Admin settles Seller 1's second payout -> automatically applies -50,000 ADJUSTMENT!
    # 210,000 new earnings - 50,000 carry-forward = 160,000 santim!
    _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    payout2 = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": seller1_id,
            "method": "Bank Transfer",
            "reference": "CBE-TX-0002",
            "markPaid": True,
        },
    )
    assert payout2.status_code == 201, payout2.text
    assert payout2.json()["amountMinor"] == 160_000
    adj_items = [i for i in payout2.json()["items"] if i["kind"] == "ADJUSTMENT"]
    assert len(adj_items) == 1
    assert adj_items[0]["amountMinor"] == -50_000


def test_last_unit_stock_race_reservation_expiry_late_webhook_and_paid_buyer_cancel(
    prod_sim_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Tests last-unit stock contention, reservation expiry cron, late payment, and paid cancel."""
    client, session_factory = prod_sim_env

    _, _, scarce_prod_id = _register_and_upload_seller(
        client,
        session_factory,
        name="Meron Weaver",
        email="meron.weave@example.com",
        phone="0911200001",
        shop_name="Meron Tibeb Loom",
        category_slug="clothing-and-textiles",
        product_title="One-of-One Bridal Gabi",
        price_minor=150_000,
        stock=1,  # Only 1 unit in stock!
    )

    for idx, (name, email, phone) in enumerate(
        [
            ("Buyer One", "buyer.one@example.com", "0922400001"),
            ("Buyer Two", "buyer.two@example.com", "0922400002"),
        ],
        start=1,
    ):
        reset_rate_limits()
        assert (
            client.post(
                "/api/v1/auth/register",
                json={
                    "name": name,
                    "email": email,
                    "password": "BuyerPassword99!",
                    "phone": phone,
                },
            ).status_code
            == 201
        )
        assert (
            client.post(
                "/api/v1/account/addresses",
                json={
                    "fullName": name,
                    "phone": phone,
                    "city": "Addis Ababa",
                    "line1": f"Kazanchis {idx}",
                    "isDefault": True,
                },
            ).status_code
            == 201
        )
        assert (
            client.put(
                f"/api/v1/cart/items/{scarce_prod_id}",
                json={"quantity": 1},
            ).status_code
            == 200
        )

    # Buyer A checks out first and reserves the sole unit
    _login(client, "buyer.one@example.com", "BuyerPassword99!")
    addr_a = client.get("/api/v1/account/addresses").json()[0]["id"]
    co_a = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_a, "idempotencyKey": "idem-scarce-buyer-a"},
    )
    assert co_a.status_code == 201, co_a.text
    order_a_id = co_a.json()["order"]["id"]
    tx_ref_a = co_a.json()["txRef"]

    # Buyer B attempts checkout while unit is reserved -> must fail with STOCK_INSUFFICIENT
    _login(client, "buyer.two@example.com", "BuyerPassword99!")
    addr_b = client.get("/api/v1/account/addresses").json()[0]["id"]
    co_b_blocked = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_b, "idempotencyKey": "idem-scarce-buyer-b-blocked"},
    )
    assert co_b_blocked.status_code == 409, co_b_blocked.text
    assert co_b_blocked.json()["error"]["code"] == "STOCK_INSUFFICIENT"

    # Expire Buyer A's unpaid reservation via cron
    with session_factory() as db:
        ord_a = db.get(Order, order_a_id)
        assert ord_a is not None
        ord_a.reserved_until = now_utc() - timedelta(minutes=5)
        db.commit()

    exp_res = client.post(
        "/api/v1/cron/expire-reservations",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert exp_res.status_code == 200
    assert exp_res.json()["expiredOrders"] == 1

    # Late payment attempt on expired Order A must be rejected with ORDER_NOT_PAYABLE & audited
    _login(client, "buyer.one@example.com", "BuyerPassword99!")
    late_pay = client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": tx_ref_a, "outcome": "SUCCESS"},
    )
    assert late_pay.status_code == 409, late_pay.text
    assert late_pay.json()["error"]["code"] == "ORDER_NOT_PAYABLE"

    with session_factory() as db:
        anomaly_logs = list(
            db.execute(
                sa.select(AuditLog).where(AuditLog.action == "payment.late_or_unpayable_webhook")
            )
            .scalars()
            .all()
        )
        assert len(anomaly_logs) == 1

    # Buyer B can now purchase the restocked unit, pay, and cancel BEFORE seller acceptance!
    _login(client, "buyer.two@example.com", "BuyerPassword99!")
    co_b_ok = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_b, "idempotencyKey": "idem-scarce-buyer-b-ok"},
    )
    assert co_b_ok.status_code == 201, co_b_ok.text
    order_b_id = co_b_ok.json()["order"]["id"]
    tx_ref_b = co_b_ok.json()["txRef"]

    pay_b = client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": tx_ref_b, "outcome": "SUCCESS"},
    )
    assert pay_b.status_code == 200
    assert pay_b.json()["status"] == "PAID"

    # Paid pre-acceptance cancellation by Buyer B -> full item + delivery fee refund + restock
    cancel_b = client.post(f"/api/v1/account/orders/{order_b_id}/cancel")
    assert cancel_b.status_code == 200, cancel_b.text
    cancelled_json = cancel_b.json()
    assert cancelled_json["status"] == "CANCELLED"
    assert cancelled_json["items"][0]["status"] == "CANCELLED"
    assert cancelled_json["items"][0]["platformFeeMinor"] == 0

    with session_factory() as db:
        restocked_prod = db.get(Product, scarce_prod_id)
        assert restocked_prod is not None and restocked_prod.stock == 1

    # Admin financial reports reconcile: 175,000 collected (165k + 10k deliv) == 175,000 refunded
    _login(client, ADMIN_EMAIL, ADMIN_PASSWORD)
    reports = client.get("/api/v1/admin/reports")
    assert reports.status_code == 200
    rep_json = reports.json()
    assert rep_json["grossPaidMerchandiseMinor"] == 165_000
    assert rep_json["deliveryFeesCollectedMinor"] == 10_000
    assert rep_json["processedRefundsMinor"] == 175_000
    assert rep_json["netDeliveredMerchandiseMinor"] == 0
    assert rep_json["platformFeesEarnedMinor"] == 0


def test_production_csrf_cors_cron_and_session_revocation_perimeter(
    prod_sim_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verifies strict production CSRF/Origin checks, trailing-slash CORS normalization,
    cron secret protection across all 6 jobs, and immediate session revocation on suspension.
    """
    client, _ = prod_sim_env

    # 1. Trailing slashes in CORS_ORIGINS must be normalized cleanly
    cfg = AppSettings(
        cors_origins="https://enqu-made.vercel.app/, https://www.enkumade.et/ , ",
    )
    assert cfg.cors_origin_list == [
        "https://enqu-made.vercel.app",
        "https://www.enkumade.et",
    ]

    # 2. All 6 cron endpoints enforce X-Cron-Secret
    cron_paths = [
        "/api/v1/cron/expire-reservations",
        "/api/v1/cron/expire-unaccepted",
        "/api/v1/cron/reconcile-payments",
        "/api/v1/cron/send-emails",
        "/api/v1/cron/rebuild-rankings",
        "/api/v1/cron/purge-sessions",
    ]
    for path in cron_paths:
        bad = client.post(path, headers={"X-Cron-Secret": "wrong-secret"})
        assert bad.status_code == 403
        assert bad.json()["error"]["code"] == "INVALID_CRON_SECRET"

        good = client.post(path, headers={"X-Cron-Secret": get_settings().cron_secret})
        assert good.status_code == 200, f"{path} failed: {good.text}"

    # 3. Switch settings to APP_ENV=production + ALLOW_MOCK_PAYMENT_IN_PRODUCTION=true
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("FRONTEND_URL", "https://enqu-made.vercel.app")
    monkeypatch.setenv("CORS_ORIGINS", "https://enqu-made.vercel.app/")
    monkeypatch.setenv("ALLOW_MOCK_PAYMENT_IN_PRODUCTION", "true")
    get_settings.cache_clear()

    try:
        with TestClient(client.app, base_url="https://enqu-made.vercel.app") as https_client:
            csrf_res = https_client.get("/api/v1/auth/csrf")
            assert csrf_res.status_code == 200
            csrf_token = csrf_res.json()["csrfToken"]

            # Missing Origin header in production -> 403 CSRF_FAILED
            no_origin = https_client.post(
                "/api/v1/auth/register",
                headers={"X-CSRF-Token": csrf_token},
                json={
                    "name": "Prod Buyer",
                    "email": "prod.buyer@example.com",
                    "password": "ProdPassword99!",
                },
            )
            assert no_origin.status_code == 403
            assert no_origin.json()["error"]["code"] == "CSRF_FAILED"

            # Untrusted Origin -> 403 CSRF_FAILED
            evil_origin = https_client.post(
                "/api/v1/auth/register",
                headers={"Origin": "https://evil.example", "X-CSRF-Token": csrf_token},
                json={
                    "name": "Prod Buyer",
                    "email": "prod.buyer@example.com",
                    "password": "ProdPassword99!",
                },
            )
            assert evil_origin.status_code == 403
            assert evil_origin.json()["error"]["code"] == "CSRF_FAILED"

            # Sec-Fetch-Site: cross-site -> 403 CSRF_FAILED
            cross_site = https_client.post(
                "/api/v1/auth/register",
                headers={
                    "Origin": "https://enqu-made.vercel.app",
                    "Sec-Fetch-Site": "cross-site",
                    "X-CSRF-Token": csrf_token,
                },
                json={
                    "name": "Prod Buyer",
                    "email": "prod.buyer@example.com",
                    "password": "ProdPassword99!",
                },
            )
            assert cross_site.status_code == 403
            assert cross_site.json()["error"]["code"] == "CSRF_FAILED"

            # Mismatched X-CSRF-Token -> 403 CSRF_FAILED
            bad_token = https_client.post(
                "/api/v1/auth/register",
                headers={
                    "Origin": "https://enqu-made.vercel.app",
                    "X-CSRF-Token": "mismatched-csrf-token-value",
                },
                json={
                    "name": "Prod Buyer",
                    "email": "prod.buyer@example.com",
                    "password": "ProdPassword99!",
                },
            )
            assert bad_token.status_code == 403
            assert bad_token.json()["error"]["code"] == "CSRF_FAILED"

            # Valid Origin (despite trailing slash in CORS_ORIGINS) + matching CSRF token -> 201!
            prod_headers = {
                "Origin": "https://enqu-made.vercel.app",
                "X-CSRF-Token": csrf_token,
            }
            reg_ok = https_client.post(
                "/api/v1/auth/register",
                headers=prod_headers,
                json={
                    "name": "Prod Buyer",
                    "email": "prod.buyer@example.com",
                    "password": "ProdPassword99!",
                },
            )
            assert reg_ok.status_code == 201, reg_ok.text
            prod_user_id = reg_ok.json()["id"]
            buyer_session_cookie = https_client.cookies.get("enku_session")
            assert buyer_session_cookie

            # Admin suspends the user -> active session must be revoked immediately!
            csrf_admin = https_client.get("/api/v1/auth/csrf").json()["csrfToken"]
            admin_login = https_client.post(
                "/api/v1/auth/login",
                headers={
                    "Origin": "https://enqu-made.vercel.app",
                    "X-CSRF-Token": csrf_admin,
                },
                json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
            )
            assert admin_login.status_code == 200, admin_login.text
            csrf_after_login = https_client.cookies.get("enku_csrf") or csrf_admin

            suspend = https_client.patch(
                f"/api/v1/admin/users/{prod_user_id}",
                headers={
                    "Origin": "https://enqu-made.vercel.app",
                    "X-CSRF-Token": csrf_after_login,
                },
                json={"status": "SUSPENDED", "reason": "Security test suspension"},
            )
            assert suspend.status_code == 200, suspend.text

            # Presenting the suspended user's old session cookie now returns 401
            https_client.cookies.clear()
            me_after_suspend = https_client.get(
                "/api/v1/auth/me",
                headers={"Cookie": f"enku_session={buyer_session_cookie}"},
            )
            assert me_after_suspend.status_code == 401
    finally:
        monkeypatch.setenv("APP_ENV", "test")
        get_settings.cache_clear()

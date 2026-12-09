"""Production critical-path & failure-mode integration suite across Buyer, Seller, and Admin.

Covers:
1. Multi-seller `SELLER`-mode checkout -> cold-start mock payment -> Seller 1 delivers while
   Seller 2 expires via 48h `expire-unaccepted` SLA cron -> exact per-shipment delivery-fee
   attribution (Seller 2's delivery-fee refund never wipes out Seller 1's earned delivery fee!)
   -> Admin payout settlement -> post-payout partial refund negative `ADJUSTMENT` carry-forward.
2. Last-unit stock contention (`STOCK_INSUFFICIENT`), unpaid reservation expiry cron restock,
   late payment webhook rejection + anomaly audit (`ORDER_NOT_PAYABLE`), and paid pre-acceptance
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
from app.models import AuditLog, Base, Category, DeliveryZone, Order, Product, Setting, Shipment
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.storage import LocalStorageAdapter, get_storage
from app.services.settings import invalidate_settings_cache

VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


@pytest.fixture()
def prod_sim_env(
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
        addis_zone.fee_minor = 10_000  # ETB 100.00 per seller shipment

        # Setpayout & ranking holdDays=0 so settlements and rankings run immediately in test
        for key, val in [
            ("payouts.holdDays", 0),
            ("ranking.holdDays", 0),
            ("delivery.mode", "SELLER"),
            ("fees.commissionBps", 1000),  # 10% platform commission
            ("moderation.productsRequireReview", False),
        ]:
            setting = db.get(Setting, key)
            assert setting is not None
            setting.value_json = val
        db.commit()

    invalidate_settings_cache()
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
    """Register user, submit seller application, approve as admin, and publish one product.

    Returns `(user_id, seller_id, product_id)`.
    """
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

    presign_doc = client.post(
        "/api/v1/uploads/presign",
        json={
            "purpose": "verification_doc",
            "filename": "id.pdf",
            "contentType": "application/pdf",
            "sizeBytes": len(VALID_PDF_BYTES),
        },
    )
    assert presign_doc.status_code == 200, presign_doc.text
    doc_data = presign_doc.json()
    put_doc = client.put(
        urlsplit(doc_data["uploadUrl"]).path,
        content=VALID_PDF_BYTES,
        headers={"Content-Type": "application/pdf"},
    )
    assert put_doc.status_code == 201, put_doc.text

    apply_res = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": shop_name,
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Handcrafted Ethiopian artisan workshop with verified studio.",
            "categoryIds": [cat_id],
            "verificationDocs": [doc_data["fileKey"]],
        },
    )
    assert apply_res.status_code == 201, apply_res.text
    seller_id = apply_res.json()["id"]

    # Admin approves seller
    _login(client, "admin@enkumade.et", "ChangeMeAdmin123!")
    approve = client.patch(
        f"/api/v1/admin/sellers/{seller_id}",
        json={"decision": "APPROVE"},
    )
    assert approve.status_code == 200, approve.text

    # Seller logs in and publishes product
    _login(client, email, "CraftPassword99!")
    presign_img = client.post(
        "/api/v1/uploads/presign",
        json={
            "purpose": "product_image",
            "filename": "craft.png",
            "contentType": "image/png",
            "sizeBytes": len(VALID_PNG_BYTES),
        },
    )
    assert presign_img.status_code == 200
    img_data = presign_img.json()
    put_img = client.put(
        urlsplit(img_data["uploadUrl"]).path,
        content=VALID_PNG_BYTES,
        headers={"Content-Type": "image/png"},
    )
    assert put_img.status_code == 201

    create_prod = client.post(
        "/api/v1/seller/products",
        json={
            "title": product_title,
            "categoryId": cat_id,
            "description": "Authentic handmade Ethiopian craft piece ready for dispatch.",
            "priceMinor": price_minor,
            "stock": stock,
            "images": [{"url": img_data["publicUrl"], "alt": product_title, "position": 0}],
            "submitForPublish": True,
        },
    )
    assert create_prod.status_code == 201, create_prod.text
    assert create_prod.json()["status"] == "PUBLISHED"
    return user_id, seller_id, create_prod.json()["id"]


def test_multi_seller_partial_sla_cancellation_delivery_fee_and_post_payout_refund_carryforward(
    prod_sim_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Tests the highest-risk multi-seller money, SLA, delivery-fee, and payout carry-forward path."""
    client, session_factory = prod_sim_env

    _, seller1_id, prod1_id = _register_and_upload_seller(
        client,
        session_factory,
        name="Tigist Goldsmith",
        email="tigist.gold@example.com",
        phone="0911100001",
        shop_name="Tigist Filigree Studio",
        category_slug="jewelry",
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
    cross_get = client.get(f"/api/v1/seller/products/{prod1_id}")
    assert cross_get.status_code == 404
    cross_patch = client.patch(
        f"/api/v1/seller/products/{prod1_id}",
        json={"title": "Hijack Attempt"},
    )
    assert cross_patch.status_code == 404

    # Self-purchase guard: Seller 1 cannot check out their own product
    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    s1_addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Tigist Goldsmith",
            "phone": "0911100001",
            "city": "addis-ababa",
            "line1": "Piazza Studio 4",
            "isDefault": True,
        },
    )
    assert s1_addr.status_code == 201
    client.post("/api/v1/cart/items", json={"productId": prod1_id, "quantity": 1})
    self_quote = client.post(
        "/api/v1/checkout/quote",
        json={"addressId": s1_addr.json()["id"]},
    )
    assert self_quote.status_code in {400, 422}
    assert self_quote.json()["error"]["code"] == "SELF_PURCHASE_BLOCKED"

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
            "city": "addis-ababa",
            "subCity": "Bole",
            "line1": "Bole Atlas 19",
            "isDefault": True,
        },
    )
    assert addr_res.status_code == 201
    buyer_addr_id = addr_res.json()["id"]

    assert client.post("/api/v1/cart/items", json={"productId": prod1_id, "quantity": 1}).status_code == 200
    assert client.post("/api/v1/cart/items", json={"productId": prod2_id, "quantity": 1}).status_code == 200

    quote = client.post("/api/v1/checkout/quote", json={"addressId": buyer_addr_id})
    assert quote.status_code == 200, quote.text
    q_json = quote.json()
    assert q_json["shipmentCount"] == 2
    assert q_json["subtotalMinor"] == 300_000
    assert q_json["deliveryFeeMinor"] == 20_000  # 10,000 per seller shipment
    assert q_json["totalMinor"] == 320_000
    assert q_json["deliveryMode"] == "SELLER"

    checkout = client.post(
        "/api/v1/checkout",
        json={"addressId": buyer_addr_id, "idempotencyKey": "idem-multi-seller-001"},
    )
    assert checkout.status_code == 201, checkout.text
    order_id = checkout.json()["orderId"]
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
    s1_ship_id = s1_detail.json()["shipment"]["id"]
    s1_item_id = s1_detail.json()["items"][0]["id"]

    for next_status in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        tr = client.post(
            f"/api/v1/seller/shipments/{s1_ship_id}/transition",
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
    # Seller 1 net = (200,000 gross - 20,000 10% fee) + 10,000 delivery = 190,000 santim.
    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    s1_dash = client.get("/api/v1/seller/dashboard")
    assert s1_dash.status_code == 200
    dash_json = s1_dash.json()
    assert dash_json["grossDeliveredSalesMinor"] == 200_000
    assert dash_json["platformFeesMinor"] == 20_000
    assert dash_json["deliveryFeesEarnedMinor"] == 10_000
    assert dash_json["estimatedNetEarningsMinor"] == 190_000
    assert dash_json["availableBalanceMinor"] == 190_000

    s1_order_after = client.get(f"/api/v1/seller/orders/{order_id}")
    assert s1_order_after.status_code == 200
    assert s1_order_after.json()["sellerDeliveryFeeMinor"] == 10_000
    assert s1_order_after.json()["sellerNetMinor"] == 190_000

    # Seller 2 earned 0
    _login(client, "dawit.clay@example.com", "CraftPassword99!")
    s2_dash = client.get("/api/v1/seller/dashboard")
    assert s2_dash.status_code == 200
    assert s2_dash.json()["estimatedNetEarningsMinor"] == 0
    assert s2_dash.json()["availableBalanceMinor"] == 0

    # Admin settles Seller 1's first payout (190,000 santim)
    _login(client, "admin@enkumade.et", "ChangeMeAdmin123!")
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
    assert payout1.json()["amountMinor"] == 190_000
    assert payout1.json()["status"] == "PAID"

    # Post-payout partial refund on Seller 1's item (50,000 santim = 25% of 200,000):
    # Proportional retained fee drops 20,000 -> 15,000; new item net = 150,000 - 15,000 = 135,000.
    # Delta vs settled 180,000 = -45,000 santim negative carry-forward adjustment!
    _login(client, "hanna.buyer@example.com", "BuyerPassword99!")
    ref_req = client.post(
        f"/api/v1/account/orders/{order_id}/refund-requests",
        json={
            "orderItemId": s1_item_id,
            "reasonCode": "DAMAGED",
            "amountMinor": 50_000,
            "note": "Minor clasp scratch agreed for 25% partial refund",
        },
    )
    assert ref_req.status_code == 201, ref_req.text
    refund_id = ref_req.json()["id"]

    _login(client, "admin@enkumade.et", "ChangeMeAdmin123!")
    decide = client.post(
        f"/api/v1/admin/refunds/{refund_id}/decision",
        json={"decision": "APPROVE", "reason": "Approved 25% partial refund", "restock": False},
    )
    assert decide.status_code == 200, decide.text
    assert decide.json()["status"] == "PROCESSED"

    # Buyer places a second order with Seller 1 (1 unit = 200,000 gross, 20,000 fee, 10,000 deliv = 190,000)
    _login(client, "hanna.buyer@example.com", "BuyerPassword99!")
    client.post("/api/v1/cart/items", json={"productId": prod1_id, "quantity": 1})
    co2 = client.post(
        "/api/v1/checkout",
        json={"addressId": buyer_addr_id, "idempotencyKey": "idem-second-order-002"},
    )
    assert co2.status_code == 201
    order2_id = co2.json()["orderId"]
    assert (
        client.post(
            "/api/v1/checkout/mock-complete",
            json={"txRef": co2.json()["txRef"], "outcome": "SUCCESS"},
        ).status_code
        == 200
    )

    _login(client, "tigist.gold@example.com", "CraftPassword99!")
    s1_ship2_id = client.get(f"/api/v1/seller/orders/{order2_id}").json()["shipment"]["id"]
    for st in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        assert (
            client.post(
                f"/api/v1/seller/shipments/{s1_ship2_id}/transition",
                json={"status": st, "trackingRef": "ETH-COUR-772" if st == "DISPATCHED" else None},
            ).status_code
            == 200
        )

    # Admin settles Seller 1's second payout -> automatically applies -45,000 ADJUSTMENT!
    # 190,000 new earnings - 45,000 carry-forward = 145,000 santim!
    _login(client, "admin@enkumade.et", "ChangeMeAdmin123!")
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
    assert payout2.json()["amountMinor"] == 145_000
    adj_items = [i for i in payout2.json()["items"] if i["kind"] == "ADJUSTMENT"]
    assert len(adj_items) == 1
    assert adj_items[0]["amountMinor"] == -45_000


def test_last_unit_stock_race_reservation_expiry_late_webhook_and_paid_buyer_cancel(
    prod_sim_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Tests last-unit stock contention, reservation expiry cron, late payment guard, and paid cancel."""
    client, session_factory = prod_sim_env

    _, _, scarce_prod_id = _register_and_upload_seller(
        client,
        session_factory,
        name="Meron Weaver",
        email="meron.weave@example.com",
        phone="0911200001",
        shop_name="Meron Tibeb Loom",
        category_slug="traditional-textiles",
        product_title="One-of-One Bridal Gabi",
        price_minor=150_000,
        stock=1,  # Only 1 unit in stock!
    )

    # Register Buyer A and Buyer B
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
                    "city": "addis-ababa",
                    "line1": f"Kazanchis {idx}",
                    "isDefault": True,
                },
            ).status_code
            == 201
        )
        assert (
            client.post(
                "/api/v1/cart/items",
                json={"productId": scarce_prod_id, "quantity": 1},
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
    order_a_id = co_a.json()["orderId"]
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
    order_b_id = co_b_ok.json()["orderId"]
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

    # Admin financial reports reconcile cleanly: 160,000 collected == 160,000 refunded, 0 net delivered
    _login(client, "admin@enkumade.et", "ChangeMeAdmin123!")
    reports = client.get("/api/v1/admin/reports")
    assert reports.status_code == 200
    rep_json = reports.json()
    assert rep_json["grossPaidMerchandiseMinor"] == 150_000
    assert rep_json["deliveryFeesCollectedMinor"] == 10_000
    assert rep_json["processedRefundsMinor"] == 160_000
    assert rep_json["netDeliveredMerchandiseMinor"] == 0
    assert rep_json["platformFeesRetainedMinor"] == 0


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
        # Fetch CSRF cookie
        csrf_res = client.get("/api/v1/auth/csrf")
        assert csrf_res.status_code == 200
        csrf_token = csrf_res.json()["csrfToken"]

        # Missing Origin header in production -> 403 CSRF_FAILED
        no_origin = client.post(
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
        evil_origin = client.post(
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
        cross_site = client.post(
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
        bad_token = client.post(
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

        # Valid Origin (matched despite trailing slash in CORS_ORIGINS!) + matching CSRF token -> 201!
        prod_headers = {
            "Origin": "https://enqu-made.vercel.app",
            "X-CSRF-Token": csrf_token,
        }
        reg_ok = client.post(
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
        buyer_session_cookie = client.cookies.get("enku_session")
        assert buyer_session_cookie

        # Admin suspends the user -> active session must be revoked immediately!
        csrf_admin = client.get("/api/v1/auth/csrf").json()["csrfToken"]
        admin_login = client.post(
            "/api/v1/auth/login",
            headers={
                "Origin": "https://enqu-made.vercel.app",
                "X-CSRF-Token": csrf_admin,
            },
            json={"email": "admin@enkumade.et", "password": "ChangeMeAdmin123!"},
        )
        assert admin_login.status_code == 200
        csrf_after_login = client.cookies.get("enku_csrf") or csrf_admin

        suspend = client.patch(
            f"/api/v1/admin/users/{prod_user_id}",
            headers={
                "Origin": "https://enqu-made.vercel.app",
                "X-CSRF-Token": csrf_after_login,
            },
            json={"status": "SUSPENDED", "reason": "Security test suspension"},
        )
        assert suspend.status_code == 200

        # Presenting the suspended user's old session cookie now returns 401
        me_after_suspend = client.get(
            "/api/v1/auth/me",
            headers={"Cookie": f"enku_session={buyer_session_cookie}"},
        )
        assert me_after_suspend.status_code == 401
    finally:
        monkeypatch.setenv("APP_ENV", "test")
        get_settings.cache_clear()

"""Phase 4 comprehensive acceptance tests:
- Guest cart quote & merge on login (caps to stock)
- Per-seller shipment delivery fee calculation & outside-zone blocking
- Idempotent checkout (`idempotencyKey`) & atomic stock reservation (last-unit race: one succeeds)
- Payment security: redirect/unverified PENDING creates no paid order, bad webhook signature 403,
  amount mismatch rejected & restocked, verified webhook idempotent across duplicate deliveries
- Stale reservation expiry cron (`X-Cron-Secret`) restocks overdue unpaid orders
- Customer order isolation (Customer A cannot read/cancel Customer B's order)
"""

import json
from collections.abc import Generator
from datetime import timedelta

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_discovery_sample, seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base, DeliveryZone, Order, Product
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def phase4_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()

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
        seed_phase1(db)
        seed_discovery_sample(db)
        # Set Addis Ababa delivery fee = ETB 150 (15_000 santim) per seller shipment for test
        addis_zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.like("Addis Ababa%"))
        ).scalar_one()
        addis_zone.fee_minor = 15_000
        db.commit()

    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_factory)

    app.dependency_overrides[get_db] = _override_db

    with TestClient(app) as client:
        yield client, session_factory

    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> None:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def test_guest_merge_multi_seller_delivery_idempotency_and_webhook_dedup(
    phase4_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase4_env

    # Admin configures 10% commission (1000 bps) so platformFeeMinor snapshot is tested
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1000})
    client.post("/api/v1/auth/logout")

    # Pick 2 products from 2 DIFFERENT sellers (`selam-weaving-studio` and `harar-mesob-collective`)
    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    mesob = client.get("/api/v1/products/harari-coiled-mesob-table-basket").json()
    assert gabi["sellerId"] != mesob["sellerId"]

    # Guest cart quote computes authoritative subtotal
    guest_quote = client.post(
        "/api/v1/cart/quote",
        json={
            "items": [
                {"productId": gabi["id"], "quantity": 1},
                {"productId": mesob["id"], "quantity": 1},
            ]
        },
    )
    assert guest_quote.status_code == 200
    expected_subtotal = gabi["priceMinor"] + mesob["priceMinor"]
    assert guest_quote.json()["subtotalMinor"] == expected_subtotal

    # Customer logs in and merges guest cart (excess quantity capped to stock)
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    merged = client.post(
        "/api/v1/cart/merge",
        json={
            "items": [
                {"productId": gabi["id"], "quantity": 1},
                {"productId": mesob["id"], "quantity": 99},
            ]
        },
    ).json()
    mesob_line = next(i for i in merged["items"] if i["productId"] == mesob["id"])
    assert mesob_line["quantity"] == mesob["stock"]

    # Set mesob quantity back to 1; verify over-ordering > stock is blocked (409)
    assert (
        client.put(
            f"/api/v1/cart/items/{mesob['id']}",
            json={"quantity": mesob["stock"] + 1},
        ).status_code
        == 409
    )
    client.put(f"/api/v1/cart/items/{mesob['id']}", json={"quantity": 1})

    # Outside active zone address cannot check out -> v2 409 DELIVERY_NOT_AVAILABLE
    unsupported_addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "UnsupportedTown",
            "line1": "Main Road",
        },
    ).json()
    outside_quote = client.post(
        "/api/v1/checkout/quote",
        json={"addressId": unsupported_addr["id"]},
    )
    assert outside_quote.status_code == 409
    assert outside_quote.json()["error"]["code"] == "DELIVERY_NOT_AVAILABLE"

    # Addis Ababa address -> 2 seller shipments * 15_000 = 30_000 santim delivery fee
    addis_addr = client.post(
        "/api/v1/account/addresses",
        json={
            "label": "Home",
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "subCity": "Bole",
            "line1": "Bole Medhanialem",
            "isDefault": True,
        },
    ).json()
    quote = client.post(
        "/api/v1/checkout/quote",
        json={"addressId": addis_addr["id"]},
    ).json()
    assert quote["shipmentCount"] == 2
    assert quote["deliveryFeeMinor"] == 30_000
    assert quote["totalMinor"] == expected_subtotal + 30_000

    # Checkout with idempotencyKey -> retrying returns exact same order & decrements stock once
    console_mailer.clear()
    chk1 = client.post(
        "/api/v1/checkout",
        json={"addressId": addis_addr["id"], "idempotencyKey": "idem-order-key-001"},
    )
    assert chk1.status_code == 201
    chk2 = client.post(
        "/api/v1/checkout",
        json={"addressId": addis_addr["id"], "idempotencyKey": "idem-order-key-001"},
    )
    assert chk2.status_code == 201
    assert chk1.json()["order"]["id"] == chk2.json()["order"]["id"]
    tx_ref = chk1.json()["txRef"]
    order_id = chk1.json()["order"]["id"]

    # Stock decreased by 1, NOT 2
    assert client.get(f"/api/v1/products/{mesob['slug']}").json()["stock"] == mesob["stock"] - 1

    # Calling /checkout/verify BEFORE provider confirms leaves order PENDING_PAYMENT (never PAID)
    unverified = client.post("/api/v1/checkout/verify", json={"txRef": tx_ref}).json()
    assert unverified["status"] == "PENDING_PAYMENT"
    assert unverified["paymentStatus"] == "PENDING"

    # Webhook with invalid signature is rejected with 401 UNAUTHENTICATED (`API.md` §2)
    webhook_body = json.dumps({"txRef": tx_ref}).encode("utf-8")
    bad_wh = client.post(
        "/api/v1/payments/webhook/mock",
        content=webhook_body,
        headers={"Content-Type": "application/json", "X-Mock-Signature": "forged"},
    )
    assert bad_wh.status_code == 401

    # Provider marks payment SUCCESS; webhook fires TWICE -> recorded once, emails sent once!
    mock_payment_provider.set_mock_outcome(tx_ref, status="SUCCESS")
    valid_sig = mock_payment_provider.sign_webhook_payload(webhook_body)
    wh1 = client.post(
        "/api/v1/payments/webhook/mock",
        content=webhook_body,
        headers={"Content-Type": "application/json", "X-Mock-Signature": valid_sig},
    )
    assert wh1.status_code == 200
    assert wh1.json()["orderStatus"] == "PAID"
    assert (
        client.post(
            "/api/v1/cron/send-emails",
            headers={"X-Cron-Secret": get_settings().cron_secret},
        ).status_code
        == 200
    )
    emails_after_first = len(console_mailer.outbox)
    # 1 customer email + 2 distinct seller emails = 3
    assert emails_after_first == 3

    wh2 = client.post(
        "/api/v1/payments/webhook/mock",
        content=webhook_body,
        headers={"Content-Type": "application/json", "X-Mock-Signature": valid_sig},
    )
    assert wh2.status_code == 200
    assert (
        client.post(
            "/api/v1/cron/send-emails",
            headers={"X-Cron-Secret": get_settings().cron_secret},
        ).status_code
        == 200
    )
    assert len(console_mailer.outbox) == emails_after_first

    # Return-page /checkout/verify is PAID idempotently; platformFeeMinor snapshotted; cart empty
    order_detail = client.post("/api/v1/checkout/verify", json={"txRef": tx_ref}).json()
    assert order_detail["id"] == order_id
    assert order_detail["status"] == "PAID"
    assert all(i["platformFeeMinor"] > 0 for i in order_detail["items"])
    assert client.get("/api/v1/cart").json()["items"] == []


def test_last_unit_race_amount_mismatch_expiry_cron_and_order_permissions(
    phase4_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase4_env

    # Painting has stock == 1
    painting = client.get("/api/v1/products/addis-morning-coffee-ceremony-study").json()
    assert painting["stock"] == 1

    # Register Customer B so both Customer A and Customer B attempt to buy the single painting
    client.post(
        "/api/v1/auth/register",
        json={
            "name": "Dawit Bekele",
            "email": "dawit@example.com",
            "password": "DawitSecure!2026",
        },
    )
    addr_b = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Dawit Bekele",
            "phone": "+251922000222",
            "city": "Addis Ababa",
            "line1": "Kazanchis",
        },
    ).json()
    client.put(f"/api/v1/cart/items/{painting['id']}", json={"quantity": 1})
    client.post("/api/v1/auth/logout")

    # Customer A also puts the last-unit painting in their cart BEFORE either checks out
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr_a = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "line1": "Piassa",
        },
    ).json()
    client.put(f"/api/v1/cart/items/{painting['id']}", json={"quantity": 1})

    # Customer A checks out the last unit -> 201, stock is now 0
    win_chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_a["id"], "idempotencyKey": "race-winner-key"},
    )
    assert win_chk.status_code == 201
    order_a_id = win_chk.json()["order"]["id"]
    tx_a = win_chk.json()["txRef"]
    client.post("/api/v1/auth/logout")

    # Customer B tries checkout for the same last unit -> 409 STOCK_INSUFFICIENT & 404 on A's order
    _login(client, "dawit@example.com", "DawitSecure!2026")
    lose_chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_b["id"], "idempotencyKey": "race-loser-key"},
    )
    assert lose_chk.status_code == 409
    assert lose_chk.json()["error"]["code"] == "STOCK_INSUFFICIENT"
    assert client.get(f"/api/v1/account/orders/{order_a_id}").status_code == 404
    assert client.post(f"/api/v1/account/orders/{order_a_id}/cancel").status_code == 404
    client.post("/api/v1/auth/logout")

    # Amount mismatch on verification is rejected (422), marks order FAILED, and restocks painting!
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    mock_payment_provider.set_mock_outcome(tx_a, status="SUCCESS", amount_minor=100)
    mismatch = client.post("/api/v1/checkout/verify", json={"txRef": tx_a})
    assert mismatch.status_code == 422
    assert mismatch.json()["error"]["code"] == "PAYMENT_AMOUNT_MISMATCH"
    assert client.get(f"/api/v1/account/orders/{order_a_id}").json()["status"] == "FAILED"
    assert client.get(f"/api/v1/products/{painting['slug']}").json()["stock"] == 1

    # Place another unpaid order, rewind reserved_until into the past, and run expiry cron
    chk_exp = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_a["id"], "idempotencyKey": "expiry-test-key"},
    )
    assert chk_exp.status_code == 201
    exp_order_id = chk_exp.json()["order"]["id"]
    assert client.get(f"/api/v1/products/{painting['slug']}").json()["stock"] == 0

    with session_factory() as db:
        order_row = db.get(Order, exp_order_id)
        assert order_row is not None
        order_row.reserved_until = now_utc() - timedelta(minutes=5)
        db.commit()

    # Wrong cron secret blocked; valid cron secret expires order & restocks painting back to 1
    assert (
        client.post(
            "/api/v1/cron/expire-reservations",
            headers={"X-Cron-Secret": "wrong"},
        ).status_code
        == 403
    )
    cron_ok = client.post(
        "/api/v1/cron/expire-reservations",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert cron_ok.status_code == 200
    assert cron_ok.json()["expiredOrders"] == 1
    assert client.get(f"/api/v1/account/orders/{exp_order_id}").json()["status"] == "EXPIRED"

    with session_factory() as db:
        prod_after = db.get(Product, painting["id"])
        assert prod_after is not None and prod_after.stock == 1


def test_canonical_cities_own_shop_merge_warning_decrease_over_stock_and_loopback_csrf(
    phase4_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase4_env

    # 1. Canonical cities endpoint marks active delivery zone cities vs unsupported cities
    cities = client.get("/api/v1/cities").json()
    addis = next(c for c in cities if c["slug"] == "addis-ababa")
    jimma = next(c for c in cities if c["slug"] == "jimma")
    assert addis["inActiveZone"] is True
    assert addis["feeMinor"] == 15_000
    assert jimma["inActiveZone"] is False

    # 2. Loopback dev origin (127.0.0.1:3000) succeeds while external origin is blocked
    csrf_res = client.get("/api/v1/auth/csrf")
    csrf_token = csrf_res.json()["csrfToken"]
    evil_login = client.post(
        "/api/v1/auth/login",
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
        headers={"Origin": "https://evil.example", "X-CSRF-Token": csrf_token},
    )
    assert evil_login.status_code == 403
    assert evil_login.json()["error"]["code"] == "CSRF_FAILED"

    loopback_login = client.post(
        "/api/v1/auth/login",
        json={"email": "seller@enkumade.et", "password": "SellerPass!2026"},
        headers={"Origin": "http://127.0.0.1:3000", "X-CSRF-Token": csrf_token},
    )
    assert loopback_login.status_code == 200

    # 3. Seller merging own-shop item receives explicit warning instead of silent empty cart
    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    seller_csrf = client.cookies.get("enku_csrf") or csrf_token
    merged_seller = client.post(
        "/api/v1/cart/merge",
        json={"items": [{"productId": gabi["id"], "quantity": 1}]},
        headers={"Origin": "http://127.0.0.1:3000", "X-CSRF-Token": seller_csrf},
    ).json()
    assert merged_seller["items"] == []
    assert any("own shop" in w for w in merged_seller["warnings"])
    client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "http://127.0.0.1:3000", "X-CSRF-Token": seller_csrf},
    )

    # 4. Customer with 3 items in cart can decrease quantity cleanly even if stock drops to 1
    cust_login = client.post(
        "/api/v1/auth/login",
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
        headers={"X-CSRF-Token": seller_csrf},
    )
    assert cust_login.status_code == 200
    cust_csrf = client.cookies.get("enku_csrf") or seller_csrf
    mesob = client.get("/api/v1/products/harari-coiled-mesob-table-basket").json()
    assert mesob["stock"] == 3
    client.put(
        f"/api/v1/cart/items/{mesob['id']}",
        json={"quantity": 3},
        headers={"X-CSRF-Token": cust_csrf},
    )

    with session_factory() as db:
        prod_row = db.get(Product, mesob["id"])
        assert prod_row is not None
        prod_row.stock = 1
        db.commit()

    decreased = client.put(
        f"/api/v1/cart/items/{mesob['id']}",
        json={"quantity": 2},
        headers={"X-CSRF-Token": cust_csrf},
    )
    assert decreased.status_code == 200
    body = decreased.json()
    assert body["items"][0]["quantity"] == 1
    assert body["items"][0]["isAvailable"] is True
    assert any("maximum available stock" in w for w in body["warnings"])

    # 5. Public endpoints expose Cache-Control headers & /leaderboard/new-artisans works cleanly
    cats_res = client.get("/api/v1/categories")
    assert cats_res.status_code == 200
    assert "max-age=" in cats_res.headers.get("cache-control", "")

    new_artisans_res = client.get("/api/v1/leaderboard/new-artisans")
    assert new_artisans_res.status_code == 200
    assert isinstance(new_artisans_res.json(), list)
    assert len(new_artisans_res.json()) >= 1
    assert "max-age=" in new_artisans_res.headers.get("cache-control", "")


def test_order_placed_event_uses_customer_actor_role_for_seller_buyer(
    phase4_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """When a seller checks out from another shop, ORDER_PLACED must record actorRole='CUSTOMER'."""
    client, _ = phase4_env
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    # Buy a basket belonging to harar-mesob-collective (not selam-weaving-studio)
    baskets = client.get("/api/v1/products?category=baskets").json()["items"]
    assert len(baskets) >= 1
    target_basket = baskets[0]

    addr_res = client.post(
        "/api/v1/account/addresses",
        json={
            "label": "Studio Delivery",
            "fullName": "Selam Buyer",
            "phone": "0911998877",
            "city": "Addis Ababa",
            "line1": "Bole Atlas",
            "isDefault": True,
        },
    )
    assert addr_res.status_code == 201
    addr_id = addr_res.json()["id"]

    put_cart = client.put(f"/api/v1/cart/items/{target_basket['id']}", json={"quantity": 1})
    assert put_cart.status_code == 200

    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr_id, "idempotencyKey": "seller-buying-idem-001"},
    )
    assert chk.status_code == 201
    events = chk.json()["order"]["events"]
    assert len(events) >= 1
    assert events[0]["toStatus"] == "PENDING_PAYMENT"
    assert events[0]["actorRole"] == "CUSTOMER"

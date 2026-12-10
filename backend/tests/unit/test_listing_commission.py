"""End-to-end tests for automatic 5% product listing commission markup and display."""

from collections.abc import Generator
from pathlib import Path

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
from app.core.money import compute_commission_minor, compute_listing_price_minor
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_discovery_sample, seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.storage import LocalStorageAdapter, get_storage
from app.services.settings import invalidate_settings_cache

VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


@pytest.fixture()
def commission_env(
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
        seed_phase1(db)
        seed_discovery_sample(db)
        db.commit()

    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_factory)

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: isolated_storage

    with TestClient(app) as client:
        yield client, session_factory

    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> None:
    reset_rate_limits()
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def test_automatic_5_percent_commission_across_listing_cart_checkout_payout_and_rankings(
    commission_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = commission_env

    # 1. Public settings expose active 500 bps (5%) commission rate
    pub_settings = client.get("/api/v1/settings/public")
    assert pub_settings.status_code == 200
    assert pub_settings.json()["commissionBps"] == 500

    # 2. Seller creates product with base price ETB 1,000 (100_000 santim) -> listing ETB 1,050
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    cats = client.get("/api/v1/categories").json()
    sign = client.post(
        "/api/v1/uploads/sign",
        json={
            "purpose": "product_image",
            "filename": "basket.png",
            "contentType": "image/png",
            "sizeBytes": len(VALID_PNG_BYTES),
        },
    ).json()
    put_res = client.put(sign["uploadUrl"], content=VALID_PNG_BYTES)
    assert put_res.status_code == 200

    created = client.post(
        "/api/v1/seller/products",
        json={
            "categoryId": cats[0]["id"],
            "title": "Handwoven Mesa Commission Test Basket",
            "description": "Carefully woven highland basket for commission pricing test.",
            "priceMinor": 100_000,
            "stock": 5,
            "images": [{"url": sign["publicUrl"], "alt": "Basket"}],
            "submitForPublish": True,
        },
    )
    assert created.status_code == 201, created.text
    seller_prod = created.json()
    assert seller_prod["priceMinor"] == 100_000
    assert seller_prod["basePriceMinor"] == 100_000
    assert seller_prod["commissionBps"] == 500
    assert seller_prod["commissionMinor"] == 5_000
    assert seller_prod["listingPriceMinor"] == 105_000
    prod_id = seller_prod["id"]
    prod_slug = seller_prod["slug"]
    client.post("/api/v1/auth/logout")

    # Admin approves listing and checks AdminProductItem commission fields
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    mod = client.post(
        f"/api/v1/admin/products/{prod_id}/moderation",
        json={"decision": "APPROVE"},
    )
    assert mod.status_code == 200
    mod_json = mod.json()
    assert mod_json["basePriceMinor"] == 100_000
    assert mod_json["commissionMinor"] == 5_000
    assert mod_json["listingPriceMinor"] == 105_000
    client.post("/api/v1/auth/logout")

    # 3. Buyer sees ETB 1,050 (105_000) across catalogue, detail, filter, wishlist, and cart quote
    prod_detail = client.get(f"/api/v1/products/{prod_slug}")
    assert prod_detail.status_code == 200
    assert prod_detail.json()["priceMinor"] == 105_000

    filtered = client.get(
        "/api/v1/products",
        params={"q": "Mesa Commission Test", "minPriceMinor": 105_000, "maxPriceMinor": 105_000},
    )
    assert filtered.status_code == 200
    assert any(p["id"] == prod_id and p["priceMinor"] == 105_000 for p in filtered.json()["items"])

    excluded = client.get(
        "/api/v1/products",
        params={"q": "Mesa Commission Test", "maxPriceMinor": 104_999},
    )
    assert excluded.status_code == 200
    assert all(p["id"] != prod_id for p in excluded.json()["items"])

    guest_quote = client.post(
        "/api/v1/cart/quote",
        json={"items": [{"productId": prod_id, "quantity": 2}]},
    )
    assert guest_quote.status_code == 200
    assert guest_quote.json()["items"][0]["unitPriceMinor"] == 105_000
    assert guest_quote.json()["subtotalMinor"] == 210_000

    # 4. Customer buys 2 units -> admin changes commission mid-flight; snapshot keeps 10_000 fee
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    assert client.put(f"/api/v1/cart/items/{prod_id}", json={"quantity": 2}).status_code == 200
    cart = client.get("/api/v1/cart").json()
    assert cart["subtotalMinor"] == 210_000

    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "line1": "Bole Atlas",
        },
    ).json()
    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "comm-test-order-1"},
    )
    assert chk.status_code == 201
    chk_json = chk.json()
    order_id = chk_json["order"]["id"]
    item = chk_json["order"]["items"][0]
    item_id = item["id"]
    assert item["baseUnitPriceMinor"] == 100_000
    assert item["unitPriceMinor"] == 105_000
    assert item["lineTotalMinor"] == 210_000
    client.post("/api/v1/auth/logout")

    # Even if Admin raises commission to 10% before payment webhook, snapshot stays 5% (10_000)
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    assert (
        client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1000}).status_code
        == 200
    )
    client.post("/api/v1/auth/logout")

    # Product listing updates dynamically to 10% (110_000), while open order stays snapshotted
    assert client.get(f"/api/v1/products/{prod_slug}").json()["priceMinor"] == 110_000

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    mock_payment_provider.set_mock_outcome(chk_json["txRef"], status="SUCCESS")
    verified = client.post("/api/v1/checkout/verify", json={"txRef": chk_json["txRef"]})
    assert verified.status_code == 200
    verified_item = verified.json()["items"][0]
    assert verified_item["platformFeeMinor"] == 10_000
    client.post("/api/v1/auth/logout")

    # Deliver and verify Seller receives 100% of base price (200_000) & Leaderboard uses 200_000
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    for st in ("ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"):
        assert (
            client.post(
                f"/api/v1/seller/orders/{order_id}/items/{item_id}/status",
                json={"status": st},
            ).status_code
            == 200
        )

    dash = client.get("/api/v1/seller/dashboard").json()
    assert dash["grossDeliveredSalesMinor"] == 210_000
    assert dash["platformFeesMinor"] == 10_000
    assert dash["estimatedNetEarningsMinor"] == 200_000
    assert dash["availableBalanceMinor"] == 200_000
    client.post("/api/v1/auth/logout")

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/leaderboard.salesDisplay", json={"value": "EXACT"})
    board = client.get("/api/v1/leaderboard?period=ALL_TIME").json()
    assert board["entries"][0]["exactNetSalesMinor"] == 200_000

    # Rounding helper sanity checks (odd integer santim)
    assert compute_commission_minor(105, 500) == 5
    assert compute_listing_price_minor(105, 500) == 110
    assert compute_commission_minor(100_000, None) == 0
    assert compute_listing_price_minor(100_000, 0) == 100_000

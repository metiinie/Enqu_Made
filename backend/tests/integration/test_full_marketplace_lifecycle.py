"""End-to-end integration test covering the complete Enku Made Release-1 lifecycle
(`docs/PRD.md` §7 & `AGENTS.md` API contracts):

1. Unified `{ "error": { "code", "message", "details" } }` envelope on 422, 404, and 405.
2. Artisan applies with signed private ID upload -> Admin approves & reverifies (`REVERIFY`
   + audit log) -> Artisan sets encrypted payout method & publishes handmade listing.
3. Guest searches & views product -> Customer registers, merges guest cart, updates profile,
   saves Ethiopian delivery address, gets server-authoritative quote, and checks out.
4. Signed payment webhook verifies payment (`PAID`) -> Artisan transitions item
   `PENDING -> ACCEPTED -> PREPARING -> DISPATCHED -> DELIVERED`.
5. Leaderboard, Artisan `rank` badge, and Seller Performance reflect EAT delivered net sales.
6. Verified buyer submits review -> Artisan posts single public reply -> Admin processes
   partial refund -> Net sales & proportional platform fees adjust atomically.
"""

import json
from collections.abc import Generator
from pathlib import Path
from urllib.parse import urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
from app.core.config import get_settings
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_phase1
from app.db.session import build_engine, get_db, unit_of_work
from app.main import create_app
from app.models import Base, DeliveryZone
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.storage import LocalStorageAdapter, get_storage
from app.services.settings import invalidate_settings_cache
from tests.integration.postgres_helper import (
    ensure_alembic_upgraded,
    ensure_postgres_database,
    is_postgres_tests_required,
    truncate_postgres_tables,
)

VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"


class LifecycleClient(TestClient):
    """TestClient carrying the backing SQL dialect for PostgreSQL verification."""

    db_dialect_name: str = "sqlite"


@pytest.fixture()
def lifecycle_client(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[LifecycleClient, None, None]:
    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()

    isolated_storage = LocalStorageAdapter(root_dir=tmp_path / "storage")
    monkeypatch.setattr(local_storage_module, "local_storage", isolated_storage)
    monkeypatch.setattr(uploads_router_module, "local_storage", isolated_storage)

    test_db_url = get_settings().test_database_url
    using_postgres = ensure_postgres_database(test_db_url)
    if not using_postgres and is_postgres_tests_required():
        raise RuntimeError(
            "PostgreSQL test database is required (REQUIRE_POSTGRES_TESTS=1) "
            "for lifecycle integration tests."
        )

    if using_postgres:
        ensure_alembic_upgraded(test_db_url)
        engine = build_engine(test_db_url)
        truncate_postgres_tables(engine)
        db_dialect_name = "postgresql"
    else:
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
        db_dialect_name = "sqlite"

    session_factory = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    with session_factory() as db:
        seed_phase1(db)
        addis_zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.like("Addis Ababa%"))
        ).scalar_one()
        addis_zone.fee_minor = 12_000  # ETB 120
        db.commit()

    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_factory)

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: isolated_storage

    with LifecycleClient(app) as client:
        client.db_dialect_name = db_dialect_name
        yield client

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


def test_consistent_error_envelope_across_422_404_and_405(
    lifecycle_client: TestClient,
) -> None:
    # 422 Pydantic RequestValidationError
    res_422 = lifecycle_client.post("/api/v1/auth/login", json={"email": "not-an-email"})
    assert res_422.status_code == 422
    body_422 = res_422.json()
    assert set(body_422.keys()) == {"error"}
    assert body_422["error"]["code"] == "VALIDATION_ERROR"
    assert isinstance(body_422["error"]["details"], list)

    # 404 Unknown route
    res_404 = lifecycle_client.get("/api/v1/non-existent-endpoint")
    assert res_404.status_code == 404
    body_404 = res_404.json()
    assert set(body_404.keys()) == {"error"}
    assert body_404["error"]["code"] == "NOT_FOUND"

    # 405 Method Not Allowed
    res_405 = lifecycle_client.delete("/api/v1/health")
    assert res_405.status_code == 405
    body_405 = res_405.json()
    assert set(body_405.keys()) == {"error"}
    assert body_405["error"]["code"] == "METHOD_NOT_ALLOWED"


def test_end_to_end_release_1_marketplace_journey(lifecycle_client: TestClient) -> None:
    client = lifecycle_client

    # 1. Configure 10% commission (1000 bps) as Admin
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    set_res = client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1000})
    assert set_res.status_code == 200
    cats = client.get("/api/v1/categories").json()
    pottery_id = next(c["id"] for c in cats if c["slug"] == "pottery")
    client.post("/api/v1/auth/logout")

    # 2. Register new artisan user, upload private ID PDF & apply to open shop
    reg_artisan = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Genet Clay Artist",
            "email": "genet.clay@enkumade.et",
            "password": "ArtisanPass!2026",
        },
    )
    assert reg_artisan.status_code == 201

    id_doc = _upload_blob(
        client,
        purpose="seller_document",
        content_type="application/pdf",
        data=VALID_PDF_BYTES,
    )

    apply_res = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Genet Highland Clay",
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Hand-burnished black clay jebenas fired traditionally in Kechene.",
            "categoryIds": [pottery_id],
            "documents": [{"kind": "ID", "fileKey": id_doc["fileKey"]}],
        },
    )
    assert apply_res.status_code == 201, apply_res.text
    seller_id = apply_res.json()["id"]
    seller_slug = apply_res.json()["slug"]
    client.post("/api/v1/auth/logout")

    # 3. Admin approves AND reverifies the shop (recording AuditLog)
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    app_res = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "APPROVE"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "APPROVED"

    rev_res = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "REVERIFY", "reason": "Annual workshop ID check"},
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["verifiedAt"] is not None

    audits = client.get("/api/v1/admin/audit-logs?action=seller.reverify").json()
    assert audits["total"] >= 1
    client.post("/api/v1/auth/logout")

    # 4. Approved artisan configures encrypted payout method & publishes handmade product
    _login(client, "genet.clay@enkumade.et", "ArtisanPass!2026")
    pm_res = client.put(
        "/api/v1/seller/payout-method",
        json={
            "method": "BANK_TRANSFER",
            "bankOrProvider": "Commercial Bank of Ethiopia",
            "accountName": "Genet Highland Clay",
            "accountNumber": "100099887766",
        },
    )
    assert pm_res.status_code == 200
    assert pm_res.json()["maskedAccountNumber"].endswith("7766")

    prod_img = _upload_blob(
        client,
        purpose="product_image",
        content_type="image/png",
        data=VALID_PNG_BYTES,
    )
    prod_create = client.post(
        "/api/v1/seller/products",
        json={
            "categoryId": pottery_id,
            "title": "Kechene Ceremonial Jebena",
            "description": "Authentic hand-coiled and smoke-burnished Ethiopian coffee pot.",
            "materials": "Kechene clay",
            "dimensions": "26 cm height",
            "priceMinor": 150_000,  # ETB 1,500
            "stock": 5,
            "images": [{"url": prod_img["publicUrl"], "alt": "Black clay jebena"}],
        },
    )
    assert prod_create.status_code == 201, prod_create.text
    product_id = prod_create.json()["id"]
    product_slug = prod_create.json()["slug"]

    pub_res = client.post(f"/api/v1/seller/products/{product_id}/publish")
    assert pub_res.status_code == 200
    assert pub_res.json()["status"] == "PENDING_REVIEW"
    client.post("/api/v1/auth/logout")

    # Admin moderates & publishes the product
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    mod_res = client.post(
        f"/api/v1/admin/products/{product_id}/moderation",
        json={"decision": "APPROVE"},
    )
    assert mod_res.status_code == 200
    assert mod_res.json()["status"] == "PUBLISHED"
    client.post("/api/v1/auth/logout")

    # 5. Guest searches & views product
    search_res = client.get("/api/v1/products?q=Kechene")
    assert search_res.status_code == 200
    assert any(p["id"] == product_id for p in search_res.json()["items"])

    detail_res = client.get(f"/api/v1/products/{product_slug}")
    assert detail_res.status_code == 200
    # 150_000 base + 10% (15_000) commission = 165_000 buyer listing price
    assert detail_res.json()["priceMinor"] == 165_000

    # 6. Customer registers, updates profile, merges guest cart (qty 2), adds address & checks out
    reg_buyer = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Dawit Buyer",
            "email": "dawit.buyer@enkumade.et",
            "password": "BuyerPass!2026",
        },
    )
    assert reg_buyer.status_code == 201

    prof_res = client.patch(
        "/api/v1/account/profile",
        json={"name": "Dawit Tesfaye", "phone": "+251911223344"},
    )
    assert prof_res.status_code == 200
    assert prof_res.json()["name"] == "Dawit Tesfaye"
    assert prof_res.json()["phone"] == "+251911223344"

    merge_res = client.post(
        "/api/v1/cart/merge",
        json={"items": [{"productId": product_id, "quantity": 2}]},
    )
    assert merge_res.status_code == 200
    assert merge_res.json()["subtotalMinor"] == 330_000  # 2 * ETB 1,650 (incl. 10% commission)

    addr_res = client.post(
        "/api/v1/account/addresses",
        json={
            "label": "Home",
            "fullName": "Dawit Tesfaye",
            "phone": "+251911223344",
            "city": "Addis Ababa",
            "subCity": "Bole",
            "line1": "Bole Atlas, House 14",
            "isDefault": True,
        },
    )
    assert addr_res.status_code == 201
    address_id = addr_res.json()["id"]

    quote_res = client.post("/api/v1/checkout/quote", json={"addressId": address_id})
    assert quote_res.status_code == 200
    assert quote_res.json()["totalMinor"] == 342_000  # 330_000 + 12_000 delivery

    chk_res = client.post(
        "/api/v1/checkout",
        json={"addressId": address_id, "idempotencyKey": "e2e-lifecycle-key-1"},
    )
    assert chk_res.status_code == 201
    order_id = chk_res.json()["order"]["id"]
    order_item_id = chk_res.json()["order"]["items"][0]["id"]
    tx_ref = chk_res.json()["txRef"]
    client.post("/api/v1/auth/logout")

    # 7. Signed server-to-server payment webhook marks order PAID
    mock_payment_provider.set_mock_outcome(tx_ref, status="SUCCESS")
    webhook_payload = json.dumps({"txRef": tx_ref}).encode("utf-8")
    sig = mock_payment_provider.sign_webhook_payload(webhook_payload)
    wh_res = client.post(
        "/api/v1/payments/webhook/mock",
        content=webhook_payload,
        headers={"Content-Type": "application/json", "X-Mock-Signature": sig},
    )
    assert wh_res.status_code == 200, wh_res.text
    assert wh_res.json()["orderStatus"] == "PAID"

    # 8. Artisan fulfils order through DELIVERED
    _login(client, "genet.clay@enkumade.et", "ArtisanPass!2026")
    for next_status in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        tr_res = client.post(
            f"/api/v1/seller/orders/{order_id}/items/{order_item_id}/status",
            json={
                "status": next_status,
                "trackingRef": "ET-POST-991" if next_status == "DISPATCHED" else None,
            },
        )
        assert tr_res.status_code == 200
    client.post("/api/v1/auth/logout")

    # 9. Public Leaderboard & Artisan summary expose rank #1
    lb_res = client.get("/api/v1/leaderboard?period=ALL_TIME")
    assert lb_res.status_code == 200
    assert lb_res.json()["entries"][0]["sellerId"] == seller_id
    assert lb_res.json()["entries"][0]["rank"] == 1

    art_res = client.get(f"/api/v1/artisans/{seller_slug}")
    assert art_res.status_code == 200
    assert art_res.json()["rank"] == 1
    assert art_res.json()["completedSalesCount"] == 1

    # 10. Verified buyer submits review & artisan replies once
    _login(client, "dawit.buyer@enkumade.et", "BuyerPass!2026")
    rev_create = client.post(
        "/api/v1/reviews",
        json={
            "orderItemId": order_item_id,
            "productStars": 5,
            "sellerStars": 5,
            "body": "Beautifully balanced jebena, pours cleanly during coffee ceremony.",
        },
    )
    assert rev_create.status_code == 201
    review_id = rev_create.json()["id"]
    client.post("/api/v1/auth/logout")

    _login(client, "genet.clay@enkumade.et", "ArtisanPass!2026")
    reply_res = client.post(
        f"/api/v1/seller/reviews/{review_id}/reply",
        json={"reply": "Ameseginalehu Dawit! May it serve many joyful ceremonies."},
    )
    assert reply_res.status_code == 200, reply_res.text
    assert "Ameseginalehu" in reply_res.json()["sellerResponse"]
    client.post("/api/v1/auth/logout")

    # 11. Admin processes partial refund of ETB 550 (55_000 = 1/6 of 330_000) -> fee adjusts
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    ref_res = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": order_id,
            "orderItemId": order_item_id,
            "amountMinor": 55_000,
            "reason": "Minor glaze chip discount agreed with customer",
            "restock": False,
        },
    )
    assert ref_res.status_code == 201
    assert ref_res.json()["status"] == "PROCESSED"

    ord_admin = client.get(f"/api/v1/admin/orders/{order_id}").json()
    item_after = ord_admin["items"][0]
    assert item_after["refundedMinor"] == 55_000
    # Initial 30_000 fee; after 55_000 refund (new_net 275_000 of 330_000) -> retained fee = 25_000
    assert item_after["platformFeeMinor"] == 25_000


def test_lifecycle_runs_on_real_postgresql_when_server_reachable(
    lifecycle_client: LifecycleClient,
) -> None:
    """Lifecycle integration suite must run against PostgreSQL when a server is reachable."""
    from app.core.config import normalize_database_url

    db_url = normalize_database_url(get_settings().database_url)
    if not db_url.startswith("postgresql"):
        pytest.skip("No PostgreSQL URL configured")

    probe_url = sa.engine.make_url(db_url).set(database="postgres")
    try:
        probe = sa.create_engine(probe_url, connect_args={"connect_timeout": 3})
        with probe.connect() as conn:
            conn.execute(sa.text("SELECT 1"))
        probe.dispose()
    except Exception:
        if is_postgres_tests_required():
            raise
        pytest.skip("Local PostgreSQL server is not reachable")

    assert lifecycle_client.db_dialect_name == "postgresql"

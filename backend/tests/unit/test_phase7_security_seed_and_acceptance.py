"""Phase 7 security, privacy, seed completeness, and acceptance matrix verification."""

from collections.abc import Generator
from pathlib import Path

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_discovery_sample, seed_full_marketplace, seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base, Order, Product, SellerProfile, Shipment, User
from app.models.enums import OrderStatus, ProductStatus
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def phase7_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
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
        seed_full_marketplace(db)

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
    reset_rate_limits()
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def test_security_headers_encrypted_payout_info_and_account_anonymisation(
    phase7_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase7_env

    # 1. Strict HTTP security headers present on API responses
    health = client.get("/api/v1/health")
    assert health.status_code == 200
    assert health.headers["X-Content-Type-Options"] == "nosniff"
    assert health.headers["X-Frame-Options"] == "DENY"
    assert health.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "frame-ancestors 'none'" in health.headers["Content-Security-Policy"]

    # 2. Seller payout_info encrypted at rest & NEVER leaked on public artisan endpoints
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    saved = client.put(
        "/api/v1/seller/payout-method",
        json={
            "method": "Bank Transfer",
            "bankOrProvider": "Commercial Bank of Ethiopia",
            "accountName": "Selam Weaving PLC",
            "accountNumber": "100099887766",
        },
    )
    assert saved.status_code == 200
    assert saved.json()["configured"] is True
    assert saved.json()["maskedAccountNumber"] == "********7766"
    client.post("/api/v1/auth/logout")

    with session_factory() as db:
        seller_row = db.execute(
            sa.select(SellerProfile).where(SellerProfile.slug == "selam-weaving-studio")
        ).scalar_one()
        assert seller_row.payout_info is not None
        assert "ciphertext" in seller_row.payout_info
        assert "100099887766" not in str(seller_row.payout_info)

    public_artisan = client.get("/api/v1/artisans/selam-weaving-studio").json()
    assert "payoutInfo" not in public_artisan
    assert "100099887766" not in str(public_artisan)

    # 3. Account deletion anonymises PII, revokes session, and preserves Order records!
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    me_before = client.get("/api/v1/auth/me").json()
    customer_id = me_before["id"]

    # Wrong password rejected
    assert (
        client.post("/api/v1/account/delete", json={"password": "WrongPassword!"}).status_code
        == 401
    )

    # Open order blocks account deletion per BUSINESS_RULES.md §15
    blocked_del = client.post("/api/v1/account/delete", json={"password": "CustomerPass!2026"})
    assert blocked_del.status_code == 409
    assert blocked_del.json()["error"]["code"] == "ACCOUNT_HAS_OPEN_ORDERS"

    # Complete open order EM-261105-SEED05 as admin, then verify customer account deletion succeeds
    client.post("/api/v1/auth/logout")
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    with session_factory() as db:
        open_order = db.execute(
            sa.select(Order).where(
                Order.customer_id == customer_id,
                Order.status == OrderStatus.PAID,
            )
        ).scalar_one()
        open_ship = db.execute(
            sa.select(Shipment).where(Shipment.order_id == open_order.id)
        ).scalar_one()
        open_order_id = open_order.id
        open_ship_id = open_ship.id
    for next_state in ("PREPARING", "DISPATCHED", "DELIVERED"):
        tr_res = client.post(
            f"/api/v1/admin/orders/{open_order_id}/shipments/{open_ship_id}/transition",
            json={"to": next_state, "note": f"Completed {next_state} for test"},
        )
        assert tr_res.status_code == 200, tr_res.text
    client.post("/api/v1/auth/logout")

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    del_res = client.post("/api/v1/account/delete", json={"password": "CustomerPass!2026"})
    assert del_res.status_code == 204
    assert client.get("/api/v1/auth/me").status_code == 401

    with session_factory() as db:
        user_after = db.get(User, customer_id)
        assert user_after is not None
        assert user_after.name == "Deleted User"
        assert user_after.email.endswith("@anonymised.enkumade.local")
        assert user_after.phone is None
        retained_orders = int(
            db.execute(
                sa.select(sa.func.count(Order.id)).where(Order.customer_id == customer_id)
            ).scalar_one()
        )
        assert retained_orders >= 4


def test_full_marketplace_seed_idempotency_and_no_frontend_secrets(
    phase7_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase7_env

    # 1. Verify >= 20 published products across all 6 craft categories + rebuilt rankings
    with session_factory() as db:
        pub_count = int(
            db.execute(
                sa.select(sa.func.count(Product.id)).where(
                    Product.status == ProductStatus.PUBLISHED,
                    Product.deleted_at.is_(None),
                )
            ).scalar_one()
        )
        assert pub_count == 20

        # Re-running `seed_full_marketplace` is strictly idempotent (0 duplicate rows)
        second_run = seed_full_marketplace(db)
        assert second_run["extra_catalogue_products"] == 0
        assert second_run["seeded_orders"] == 0
        assert second_run["seeded_reviews"] == 0

    cat_list = client.get("/api/v1/categories").json()
    assert len(cat_list) == 6
    for cat in cat_list:
        cat_prods = client.get(f"/api/v1/products?category={cat['slug']}").json()
        assert cat_prods["total"] >= 2, f"Expected products in {cat['slug']}"

    # Verified rating rules demonstrated side-by-side:
    # Selam has 3 reviews (>= minCountToShowRating=3) -> ratingAvg shown!
    # Harar has 1 review (< 3) -> ratingAvg is None ("Not enough reviews yet")!
    selam_revs = client.get("/api/v1/artisans/selam-weaving-studio/reviews").json()
    assert selam_revs["ratingCount"] == 3
    assert selam_revs["ratingAvg"] is not None

    harar_revs = client.get("/api/v1/artisans/harar-mesob-collective/reviews").json()
    assert harar_revs["ratingCount"] == 1
    assert harar_revs["ratingAvg"] is None

    leaderboard = client.get("/api/v1/leaderboard?period=ALL_TIME").json()
    assert len(leaderboard["entries"]) == 2

    # 2. Static scan: ensure no backend secret env names are exposed via NEXT_PUBLIC_* in frontend/
    repo_root = Path(__file__).resolve().parents[3]
    frontend_dir = repo_root / "frontend"
    forbidden_public_tokens = (
        "NEXT_PUBLIC_SECRET_KEY",
        "NEXT_PUBLIC_DATABASE_URL",
        "NEXT_PUBLIC_CRON_SECRET",
        "NEXT_PUBLIC_PAYMENT_WEBHOOK_SECRET",
        "NEXT_PUBLIC_PAYMENT_PROVIDER_SECRET",
        "NEXT_PUBLIC_RESEND_API_KEY",
        "NEXT_PUBLIC_STORAGE_API_SECRET",
    )
    for ts_file in (frontend_dir / "src").rglob("*"):
        if ts_file.is_file() and ts_file.suffix in {".ts", ".tsx"}:
            text = ts_file.read_text(encoding="utf-8")
            for tok in forbidden_public_tokens:
                assert tok not in text, f"Forbidden secret {tok} found in {ts_file}"


def test_seller_multi_payout_accounts_encrypted_and_isolated(
    phase7_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase7_env

    _login(client, "seller@enkumade.et", "SellerPass!2026")

    # 1. Add first account -> automatically becomes default
    first = client.post(
        "/api/v1/seller/payout-accounts",
        json={
            "method": "BANK_TRANSFER",
            "bankOrProvider": "Commercial Bank of Ethiopia",
            "accountName": "Selam Weaving PLC",
            "accountNumber": "100011223344",
            "label": "Main Studio CBE",
        },
    )
    assert first.status_code == 201, first.text
    first_data = first.json()
    assert first_data["isDefault"] is True
    assert first_data["label"] == "Main Studio CBE"
    assert first_data["maskedAccountNumber"] == "********3344"

    # 2. Add second account (Telebirr) without replacing first as default
    second = client.post(
        "/api/v1/seller/payout-accounts",
        json={
            "method": "TELEBIRR",
            "bankOrProvider": "Ethio Telecom Telebirr",
            "accountName": "Selam Bekele",
            "accountNumber": "0911223344",
            "label": "Mobile Wallet",
            "isDefault": False,
        },
    )
    assert second.status_code == 201, second.text
    second_data = second.json()
    assert second_data["isDefault"] is False
    assert second_data["maskedAccountNumber"] == "******3344"

    # Duplicate account is rejected with 409
    dup = client.post(
        "/api/v1/seller/payout-accounts",
        json={
            "method": "TELEBIRR",
            "bankOrProvider": "Ethio Telecom Telebirr",
            "accountName": "Selam Bekele",
            "accountNumber": "0911223344",
        },
    )
    assert dup.status_code == 409

    listed = client.get("/api/v1/seller/payout-accounts").json()
    assert len(listed) == 2

    # 3. Verify encrypted at rest with zero plaintext account numbers in DB
    with session_factory() as db:
        seller_row = db.execute(
            sa.select(SellerProfile).where(SellerProfile.slug == "selam-weaving-studio")
        ).scalar_one()
        assert seller_row.payout_info is not None
        assert "ciphertext" in seller_row.payout_info
        raw_db_text = str(seller_row.payout_info)
        assert "100011223344" not in raw_db_text
        assert "0911223344" not in raw_db_text

    # 4. Set second account as default
    switched = client.post(f"/api/v1/seller/payout-accounts/{second_data['id']}/default")
    assert switched.status_code == 200
    assert any(a["id"] == second_data["id"] and a["isDefault"] for a in switched.json())

    summary = client.get("/api/v1/seller/payout-method").json()
    assert summary["configured"] is True
    assert summary["method"] == "TELEBIRR"
    assert len(summary["accounts"]) == 2

    # 5. Legacy PUT /seller/payout-method updates default account while preserving other accounts
    legacy_upd = client.put(
        "/api/v1/seller/payout-method",
        json={
            "method": "TELEBIRR",
            "bankOrProvider": "Telebirr SuperApp",
            "accountName": "Selam Bekele",
            "accountNumber": "0911998877",
        },
    )
    assert legacy_upd.status_code == 200
    assert legacy_upd.json()["maskedAccountNumber"] == "******8877"
    assert len(legacy_upd.json()["accounts"]) == 2

    # 6. Deleting default account promotes the remaining account; deleting final clears payout_info
    after_del_one = client.delete(f"/api/v1/seller/payout-accounts/{second_data['id']}")
    assert after_del_one.status_code == 200
    assert len(after_del_one.json()) == 1
    assert after_del_one.json()[0]["id"] == first_data["id"]
    assert after_del_one.json()[0]["isDefault"] is True

    after_del_all = client.delete(f"/api/v1/seller/payout-accounts/{first_data['id']}")
    assert after_del_all.status_code == 200
    assert after_del_all.json() == []

    summary_empty = client.get("/api/v1/seller/payout-method").json()
    assert summary_empty["configured"] is False
    assert summary_empty["accounts"] == []

    assert client.delete("/api/v1/seller/payout-accounts/missing-id").status_code == 404

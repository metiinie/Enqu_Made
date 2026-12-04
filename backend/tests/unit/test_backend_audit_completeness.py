"""Backend completeness audit tests covering architecture, security, AT-24, and API.md parity."""

import ast
import subprocess
import sys
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import AppSettings, get_settings
from app.core.dates import coerce_utc, now_utc
from app.core.rate_limit import reset_rate_limits
from app.db import seed as seed_module
from app.db.seed import seed_discovery_sample, seed_full_marketplace, seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base, EmailOutbox, SellerProfile, UserSession
from app.models.enums import OutboxStatus
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def audit_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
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


def _login(client: TestClient, email: str, password: str) -> dict[str, object]:
    reset_rate_limits()
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return dict(res.json())


def test_services_never_import_fastapi_or_commit_transactions() -> None:
    services_dir = Path(__file__).resolve().parents[2] / "app" / "services"
    py_files = sorted(services_dir.glob("*.py"))
    assert len(py_files) >= 20

    for py_file in py_files:
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root_pkg = alias.name.split(".")[0]
                    assert root_pkg not in {"fastapi", "starlette"}, (
                        f"{py_file.name} imports {alias.name}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                root_pkg = node.module.split(".")[0]
                assert root_pkg not in {"fastapi", "starlette"}, (
                    f"{py_file.name} imports from {node.module}"
                )
                assert not node.module.startswith("app.api"), (
                    f"{py_file.name} imports API router {node.module}"
                )
            elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                assert node.func.attr not in {"commit", "rollback"}, (
                    f"{py_file.name} calls .{node.func.attr}() instead of letting get_db own UoW"
                )

    # Also verify transitive runtime imports in a clean Python process
    module_names = [f"app.services.{p.stem}" for p in py_files if p.stem != "__init__"]
    script = (
        "import importlib, sys\n"
        f"mods = {module_names!r}\n"
        "for m in mods:\n"
        "    importlib.import_module(m)\n"
        "assert 'fastapi' not in sys.modules, 'fastapi was transitively imported by services!'\n"
    )
    backend_root = Path(__file__).resolve().parents[2]
    proc = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(backend_root),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, f"Subprocess failed:\n{proc.stdout}\n{proc.stderr}"


def test_at24_mailer_outage_does_not_fail_checkout_payment_confirmation(
    audit_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, session_factory = audit_env

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addrs = client.get("/api/v1/account/addresses").json()
    address_id = addrs[0]["id"]
    jebena = client.get("/api/v1/products/hand-burnished-black-clay-jebena").json()

    assert client.put(f"/api/v1/cart/items/{jebena['id']}", json={"quantity": 1}).status_code == 200
    checkout_res = client.post(
        "/api/v1/checkout",
        json={"addressId": address_id, "idempotencyKey": "at24-mail-outage-1"},
    )
    assert checkout_res.status_code == 201, checkout_res.text
    tx_ref = checkout_res.json()["txRef"]

    def _broken_send(*_args: object, **_kwargs: object) -> None:
        raise RuntimeError("Simulated SMTP/Resend outage")

    monkeypatch.setattr(console_mailer, "send", _broken_send)

    # Even with mailer completely down, payment confirmation succeeds and queues outbox emails!
    paid_res = client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": tx_ref, "outcome": "SUCCESS"},
    )
    assert paid_res.status_code == 200, paid_res.text
    assert paid_res.json()["status"] == "PAID"

    with session_factory() as db:
        pending_count = int(
            db.execute(
                sa.select(sa.func.count(EmailOutbox.id)).where(
                    EmailOutbox.status == OutboxStatus.PENDING
                )
            ).scalar_one()
        )
        assert pending_count >= 2


def test_api_md_endpoint_parity_and_privacy_invariants(
    audit_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = audit_env

    # 1. Public product sorting (topRated, bestSelling), minPrice/maxPrice, region, page/pageSize
    top_rated = client.get("/api/v1/products?sort=topRated&page=1&pageSize=5")
    assert top_rated.status_code == 200
    assert top_rated.json()["page"] == 1
    assert top_rated.json()["pageSize"] == 5

    best_selling = client.get("/api/v1/products?sort=bestSelling&minPrice=50000&maxPrice=900000")
    assert best_selling.status_code == 200
    assert len(best_selling.json()["items"]) >= 1

    # 2. Artisan products endpoint & region filter
    art_prods = client.get("/api/v1/artisans/selam-weaving-studio/products?page=1&pageSize=4")
    assert art_prods.status_code == 200
    assert art_prods.json()["total"] >= 4
    assert len(art_prods.json()["items"]) == 4

    harar_artisans = client.get("/api/v1/artisans?region=Harari&page=1&pageSize=10")
    assert harar_artisans.status_code == 200
    assert [a["slug"] for a in harar_artisans.json()] == ["harar-mesob-collective"]

    # 3. Leaderboard lowercase/camelCase periods & pagination
    for p_query in ("week", "month", "allTime"):
        lb = client.get(f"/api/v1/leaderboard?period={p_query}&page=1&pageSize=10")
        assert lb.status_code == 200, lb.text
        assert lb.json()["page"] == 1
        assert lb.json()["pageSize"] == 10

    # 4. Top-level POST /enquiries
    enq_res = client.post(
        "/api/v1/enquiries",
        json={
            "sellerSlug": "selam-weaving-studio",
            "name": "Makeda Tadesse",
            "email": "makeda@example.com",
            "message": "Can you weave a custom 3-metre runner for a wedding?",
        },
    )
    assert enq_res.status_code == 201, enq_res.text

    # 5. Customer top-level /wishlist (GET, PUT, DELETE) + private Cache-Control
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    me_res = client.get("/api/v1/auth/me")
    assert me_res.status_code == 200
    assert "no-store" in me_res.headers.get("Cache-Control", "")

    prod_id = top_rated.json()["items"][0]["id"]
    assert client.put(f"/api/v1/wishlist/{prod_id}").status_code == 204
    wl = client.get("/api/v1/wishlist")
    assert wl.status_code == 200
    assert any(p["id"] == prod_id for p in wl.json())
    assert client.delete(f"/api/v1/wishlist/{prod_id}").status_code == 204
    assert all(p["id"] != prod_id for p in client.get("/api/v1/wishlist").json())
    client.post("/api/v1/auth/logout")

    # 6. Seller product submit, pause, resume, and published slug stability
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    my_prods = client.get("/api/v1/seller/products").json()
    pub_prod = next(p for p in my_prods if p["status"] == "PUBLISHED")
    original_slug = pub_prod["slug"]

    renamed = client.patch(
        f"/api/v1/seller/products/{pub_prod['id']}",
        json={"title": f"{pub_prod['title']} Updated Edition"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["slug"] == original_slug

    paused = client.post(f"/api/v1/seller/products/{pub_prod['id']}/pause")
    assert paused.status_code == 200
    assert paused.json()["status"] == "PAUSED"

    resumed = client.post(f"/api/v1/seller/products/{pub_prod['id']}/resume")
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "PUBLISHED"
    client.post("/api/v1/auth/logout")

    # 7. Admin parity endpoints & private file_key redaction
    admin_user = _login(client, "admin@enkumade.et", "AdminPass!2026")
    with session_factory() as db:
        selam = db.execute(
            sa.select(SellerProfile).where(SellerProfile.slug == "selam-weaving-studio")
        ).scalar_one()
        selam_id = selam.id

    seller_detail = client.get(f"/api/v1/admin/sellers/{selam_id}")
    assert seller_detail.status_code == 200
    assert "fileKey" not in seller_detail.text

    # Admin seller camelCase 'needsInfo' decision normalization on pending seller
    pending_sellers = client.get("/api/v1/admin/sellers?status=PENDING").json()["items"]
    assert len(pending_sellers) >= 1
    needs_info_res = client.post(
        f"/api/v1/admin/sellers/{pending_sellers[0]['id']}/decision",
        json={"decision": "needsInfo", "reason": "Please attach a clearer workshop ID photo"},
    )
    assert needs_info_res.status_code == 200
    assert needs_info_res.json()["status"] == "NEEDS_INFO"

    # Admin product /decision alias on pending product
    pending_prods = client.get("/api/v1/admin/products?status=PENDING_REVIEW").json()["items"]
    assert len(pending_prods) >= 1
    dec_res = client.post(
        f"/api/v1/admin/products/{pending_prods[0]['id']}/decision",
        json={"decision": "approve"},
    )
    assert dec_res.status_code == 200
    assert dec_res.json()["status"] == "PUBLISHED"

    # Admin category create + delete (soft deactivate)
    new_cat = client.post("/api/v1/admin/categories", json={"name": "Horn Carvings"})
    assert new_cat.status_code == 201
    cat_id = new_cat.json()["id"]
    assert client.delete(f"/api/v1/admin/categories/{cat_id}").status_code == 204

    # Admin review /hide & /unhide aliases
    all_reviews = client.get("/api/v1/admin/reviews").json()["items"]
    rev_id = all_reviews[0]["id"]
    hide_res = client.post(
        f"/api/v1/admin/reviews/{rev_id}/hide",
        json={"reason": "Contains external phone number"},
    )
    assert hide_res.status_code == 200
    assert hide_res.json()["status"] == "HIDDEN"
    unhide_res = client.post(f"/api/v1/admin/reviews/{rev_id}/unhide")
    assert unhide_res.status_code == 200
    assert unhide_res.json()["status"] == "VISIBLE"

    # Admin enquiries & reports/sales, reports/orders, audit-log filters
    admin_enqs = client.get("/api/v1/admin/enquiries?page=1&pageSize=10")
    assert admin_enqs.status_code == 200
    assert admin_enqs.json()["total"] >= 1

    sales_rep = client.get("/api/v1/admin/reports/sales")
    assert sales_rep.status_code == 200
    assert "grossPaidMerchandiseMinor" in sales_rep.json()

    orders_rep = client.get("/api/v1/admin/reports/orders")
    assert orders_rep.status_code == 200
    assert "COMPLETED" in orders_rep.json()

    audit_res = client.get(
        f"/api/v1/admin/audit-log?actorId={admin_user['id']}&entityId={rev_id}&page=1&pageSize=10"
    )
    assert audit_res.status_code == 200
    assert audit_res.json()["total"] >= 2


def test_session_half_life_refresh_production_csrf_and_seller_unpaid_balance_guard(
    audit_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, session_factory = audit_env

    # 1. Sliding session half-life refresh
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    with session_factory() as db:
        sess = db.execute(
            sa.select(UserSession)
            .where(UserSession.revoked_at.is_(None))
            .order_by(UserSession.created_at.desc())
            .limit(1)
        ).scalar_one()
        near_expiry = now_utc() + timedelta(days=2)
        sess.expires_at = near_expiry
        sess_id = sess.id
        db.commit()

    assert client.get("/api/v1/auth/me").status_code == 200
    with session_factory() as db:
        refreshed = db.get(UserSession, sess_id)
        assert refreshed is not None
        assert coerce_utc(refreshed.expires_at) > near_expiry + timedelta(days=10)
    client.post("/api/v1/auth/logout")

    # 2. Seller with unpaid delivered earnings cannot delete account (SELLER_HAS_UNPAID_BALANCE)
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    seller_del = client.post("/api/v1/account/delete", json={"password": "SellerPass!2026"})
    assert seller_del.status_code == 409
    assert seller_del.json()["error"]["code"] == "SELLER_HAS_UNPAID_BALANCE"
    client.post("/api/v1/auth/logout")

    # 3. Production CSRF enforcement requires BOTH Origin AND matching double-submit token
    prod_settings = AppSettings(
        app_env="production",
        secret_key="prod-secret-key-at-least-32-bytes-long!!",
        encryption_key="prod-encryption-key-at-least-32-bytes!!",
        cron_secret="prod-cron-secret-at-least-16!!",
        payment_webhook_secret="prod-webhook-secret-at-least-16!!",
        cors_origins="https://enkumade.et",
    )
    monkeypatch.setattr("app.auth.csrf.get_settings", lambda: prod_settings)
    monkeypatch.setattr("app.auth.sessions.get_settings", lambda: prod_settings)

    # Missing Origin -> 403 CSRF_FAILED
    no_origin = client.post(
        "/api/v1/auth/login",
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
    )
    assert no_origin.status_code == 403
    assert no_origin.json()["error"]["code"] == "CSRF_FAILED"

    # Origin present, missing double-submit token -> 403 CSRF_FAILED
    no_token = client.post(
        "/api/v1/auth/login",
        headers={"Origin": "https://enkumade.et"},
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
    )
    assert no_token.status_code == 403
    assert no_token.json()["error"]["code"] == "CSRF_FAILED"

    # Issue Secure CSRF cookie over HTTPS + send matching X-CSRF-Token + Origin -> 200 OK
    with TestClient(client.app, base_url="https://enkumade.et") as https_client:
        csrf_res = https_client.get("/api/v1/auth/csrf")
        csrf_tok = csrf_res.json()["csrfToken"]
        ok_prod_login = https_client.post(
            "/api/v1/auth/login",
            headers={
                "Origin": "https://enkumade.et",
                "X-CSRF-Token": csrf_tok,
            },
            json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
        )
        assert ok_prod_login.status_code == 200

    # Restore cached dev settings
    get_settings.cache_clear()

    # 4. Production seed guard blocks --demo / --full
    monkeypatch.setenv("APP_ENV", "production")
    with pytest.raises(RuntimeError, match="Demo seed data"):
        seed_module.main(["--demo"])

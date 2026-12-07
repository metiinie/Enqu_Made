"""Phase 1 comprehensive tests: auth, roles, CSRF, rate limits, seed, categories,
settings (`[CONFIRM]` warnings), user suspension, and audit logs.
"""

from collections.abc import Generator
from urllib.parse import parse_qs, urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base
from app.providers.mail import console_mailer
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def test_env(
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
    console_mailer.clear()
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
    testing_session_local = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    with testing_session_local() as db:
        first_seed = seed_phase1(db)
        second_seed = seed_phase1(db)
        assert first_seed["users"] == 3
        assert first_seed["categories"] == 6
        assert first_seed["settings"] == 28
        assert first_seed["delivery_zones"] == 2
        # Second run must be a no-op (idempotent)
        assert second_seed == {"users": 0, "categories": 0, "settings": 0, "delivery_zones": 0}

    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield from unit_of_work(testing_session_local)

    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as client:
        yield client, testing_session_local

    reset_rate_limits()
    console_mailer.clear()
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> TestClient:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return client


def test_all_three_roles_sign_in_and_seller_cannot_access_admin(
    test_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = test_env

    # Guest cannot access /me or /admin
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/admin/overview").status_code == 401

    # Customer sign-in
    res_cust = client.post(
        "/api/v1/auth/login",
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
    )
    assert res_cust.status_code == 200
    assert res_cust.json()["role"] == "CUSTOMER"
    assert client.get("/api/v1/admin/overview").status_code == 403
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Seller sign-in: verified APPROVED shop, strictly blocked from all /admin endpoints
    res_seller = client.post(
        "/api/v1/auth/login",
        json={"email": "seller@enkumade.et", "password": "SellerPass!2026"},
    )
    assert res_seller.status_code == 200
    seller_payload = res_seller.json()
    assert seller_payload["role"] == "SELLER"
    assert seller_payload["sellerStatus"] == "APPROVED"

    assert client.get("/api/v1/admin/overview").status_code == 403
    assert client.get("/api/v1/admin/users").status_code == 403
    assert client.get("/api/v1/admin/categories").status_code == 403
    assert client.post("/api/v1/admin/categories", json={"name": "Illegal"}).status_code == 403
    assert client.get("/api/v1/admin/settings").status_code == 403
    assert (
        client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 500}).status_code
        == 403
    )
    client.post("/api/v1/auth/logout")

    # Admin sign-in: allowed to read /admin/overview
    res_admin = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@enkumade.et", "password": "AdminPass!2026"},
    )
    assert res_admin.status_code == 200
    assert res_admin.json()["role"] == "ADMIN"

    overview = client.get("/api/v1/admin/overview")
    assert overview.status_code == 200
    overview_json = overview.json()
    assert overview_json["totalUsers"] == 3
    assert overview_json["totalCategories"] == 6
    assert overview_json["commissionConfigured"] is False
    assert overview_json["unconfirmedSettingsCount"] > 0


def test_register_forgot_reset_password_csrf_and_rate_limit(
    test_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = test_env

    # Register always creates CUSTOMER
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Meron Tadesse",
            "email": "Meron@Example.com",
            "phone": "+251911223344",
            "password": "MeronSecure!99",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["role"] == "CUSTOMER"
    assert reg.json()["email"] == "meron@example.com"

    # Duplicate email rejected
    dup = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Another",
            "email": "meron@example.com",
            "password": "MeronSecure!99",
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error"]["code"] == "EMAIL_TAKEN"

    # Cross-site Origin header blocked by CSRF guard
    csrf_res = client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "https://attacker.example"},
    )
    assert csrf_res.status_code == 403
    assert csrf_res.json()["error"]["code"] == "CSRF_FAILED"

    # Forgot + reset password revokes active session and updates password
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "meron@example.com"})
    assert forgot.status_code == 200
    assert (
        client.post(
            "/api/v1/cron/send-emails",
            headers={"X-Cron-Secret": get_settings().cron_secret},
        ).status_code
        == 200
    )
    assert len(console_mailer.outbox) == 2
    reset_mail = next(
        mail for mail in console_mailer.outbox if "reset-password?token=" in mail.text_body
    )
    body = reset_mail.text_body
    reset_line = next(line for line in body.splitlines() if "reset-password?token=" in line)
    raw_token = parse_qs(urlsplit(reset_line).query)["token"][0]

    reset_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "newPassword": "BrandNewPassword!1"},
    )
    assert reset_res.status_code == 200

    # Previous session must now be revoked
    assert client.get("/api/v1/auth/me").status_code == 401

    # Reusing same reset token fails
    reuse_res = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "newPassword": "BrandNewPassword!2"},
    )
    assert reuse_res.status_code == 422

    # Old password fails, new password works
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "meron@example.com", "password": "MeronSecure!99"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "meron@example.com", "password": "BrandNewPassword!1"},
        ).status_code
        == 200
    )

    # Rate limit triggers after 10 login calls in window
    for _ in range(8):
        client.post(
            "/api/v1/auth/login",
            json={"email": "meron@example.com", "password": "wrong"},
        )
    throttled = client.post(
        "/api/v1/auth/login",
        json={"email": "meron@example.com", "password": "wrong"},
    )
    assert throttled.status_code == 429
    assert throttled.json()["error"]["code"] == "RATE_LIMITED"


def test_categories_settings_user_status_and_audit_logs(
    test_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = test_env
    _login(client, "admin@enkumade.et", "AdminPass!2026")

    # 1. Create category -> public list includes it + audit log written
    create_cat = client.post(
        "/api/v1/admin/categories",
        json={"name": "Wood Carving"},
    )
    assert create_cat.status_code == 201
    wood_id = create_cat.json()["id"]
    assert create_cat.json()["slug"] == "wood-carving"

    public_cats = client.get("/api/v1/categories").json()
    assert any(c["id"] == wood_id for c in public_cats)

    # 2. Rename & deactivate category -> hidden publicly, visible in admin, audit written
    upd_cat = client.patch(
        f"/api/v1/admin/categories/{wood_id}",
        json={"name": "Woodwork & Carving", "isActive": False},
    )
    assert upd_cat.status_code == 200
    assert upd_cat.json()["isActive"] is False
    assert all(c["id"] != wood_id for c in client.get("/api/v1/categories").json())
    assert any(c["id"] == wood_id for c in client.get("/api/v1/admin/categories").json())

    # 3. Reorder categories -> audit written
    admin_cats = client.get("/api/v1/admin/categories").json()
    reversed_ids = [c["id"] for c in reversed(admin_cats)]
    reorder_res = client.post(
        "/api/v1/admin/categories/reorder",
        json={"orderedIds": reversed_ids},
    )
    assert reorder_res.status_code == 200
    assert reorder_res.json()[0]["id"] == reversed_ids[0]

    # 4. Settings validation, [CONFIRM] transition, and audit entry
    settings_list = client.get("/api/v1/admin/settings").json()
    comm_item = next(s for s in settings_list if s["key"] == "fees.commissionBps")
    assert comm_item["requiresConfirmation"] is True
    assert comm_item["isConfirmed"] is False
    assert comm_item["value"] is None

    # Reject float for integer setting
    bad_setting = client.put(
        "/api/v1/admin/settings/fees.commissionBps",
        json={"value": 12.5},
    )
    assert bad_setting.status_code == 422

    # Valid update confirms setting and marks commissionConfigured = True
    good_setting = client.put(
        "/api/v1/admin/settings/fees.commissionBps",
        json={"value": 1000},
    )
    assert good_setting.status_code == 200
    assert good_setting.json()["value"] == 1000
    assert good_setting.json()["isConfirmed"] is True
    assert client.get("/api/v1/admin/overview").json()["commissionConfigured"] is True

    # 5. Admin cannot suspend self, can suspend customer + audit written
    users = client.get("/api/v1/admin/users").json()["items"]
    admin_user = next(u for u in users if u["role"] == "ADMIN")
    customer_user = next(u for u in users if u["role"] == "CUSTOMER")

    assert (
        client.patch(
            f"/api/v1/admin/users/{admin_user['id']}/status",
            json={"status": "SUSPENDED"},
        ).status_code
        == 422
    )

    susp = client.patch(
        f"/api/v1/admin/users/{customer_user['id']}/status",
        json={"status": "SUSPENDED", "reason": "Policy violation test"},
    )
    assert susp.status_code == 200
    assert susp.json()["status"] == "SUSPENDED"

    # 6. Verify all actions recorded in AuditLog
    logs = client.get("/api/v1/admin/audit-logs").json()
    recorded_actions = {entry["action"] for entry in logs["items"]}
    assert {
        "category.create",
        "category.deactivate",
        "category.reorder",
        "setting.update",
        "user.status_update",
    }.issubset(recorded_actions)

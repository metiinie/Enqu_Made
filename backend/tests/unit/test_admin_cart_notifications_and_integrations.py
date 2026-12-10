"""Tests for immediate admin cart notifications and full customer/seller admin integrations."""

from collections.abc import Generator
from pathlib import Path

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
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
VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"


@pytest.fixture()
def admin_notif_env(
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


def test_immediate_cart_notifications_for_guest_and_customer_plus_read_workflow(
    admin_notif_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = admin_notif_env
    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()

    # Non-admin users cannot access admin notifications or active carts endpoints
    assert client.get("/api/v1/admin/notifications").status_code == 401
    assert client.get("/api/v1/admin/carts").status_code == 401

    # 1. Anonymous guest clicks "Add to cart" -> immediately emits CART_ADDED notification
    guest_evt = client.post(
        "/api/v1/cart/events/add",
        json={"productId": gabi["id"], "quantity": 1, "addedQuantity": 1},
    )
    assert guest_evt.status_code == 200, guest_evt.text
    assert guest_evt.json()["recorded"] is True

    # 2. Signed-in customer adds items via PUT /cart/items and decreases later
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    add_res = client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 2})
    assert add_res.status_code == 200
    # Decreasing quantity must NOT emit a duplicate CART_ADDED alert
    dec_res = client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    assert dec_res.status_code == 200
    client.post("/api/v1/auth/logout")

    # 3. Admin immediately sees both notifications, overview unread count, and active cart
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    overview = client.get("/api/v1/admin/overview").json()
    assert overview["unreadNotificationsCount"] >= 2
    assert overview["activeCartsCount"] == 1

    notif_list = client.get("/api/v1/admin/notifications?kind=CART_ADDED").json()
    assert notif_list["total"] == 2
    assert notif_list["unreadCount"] == 2
    messages = [it["message"] for it in notif_list["items"]]
    assert any("Guest shopper" in msg and gabi["title"] in msg for msg in messages)
    assert any("customer@enkumade.et" in msg and "added 2x" in msg for msg in messages)

    active_carts = client.get("/api/v1/admin/carts?q=customer@enkumade.et").json()
    assert active_carts["total"] == 1
    assert active_carts["items"][0]["totalUnits"] == 1
    assert active_carts["items"][0]["items"][0]["productId"] == gabi["id"]

    # 4. Users directory exposes customer cart/wishlist/orders integration counts
    users_res = client.get("/api/v1/admin/users?q=customer@enkumade.et").json()
    cust_row = users_res["items"][0]
    assert cust_row["activeCartItemsCount"] == 1
    assert "ordersCount" in cust_row and "wishlistCount" in cust_row

    # 5. Mark single notification read + mark all remaining read
    first_id = notif_list["items"][0]["id"]
    mark_one = client.post(f"/api/v1/admin/notifications/{first_id}/read")
    assert mark_one.status_code == 200
    assert mark_one.json()["isRead"] is True

    mark_all = client.post("/api/v1/admin/notifications/read-all")
    assert mark_all.status_code == 200
    assert client.get("/api/v1/admin/notifications").json()["unreadCount"] == 0


def test_customer_and_seller_integrations_with_admin_enquiries_payouts_and_alerts(
    admin_notif_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = admin_notif_env

    # 1. Seller configures payout account (masked summary visible to Admin, never raw secret)
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    acct = client.post(
        "/api/v1/seller/payout-accounts",
        json={
            "label": "Studio Telebirr",
            "method": "TELEBIRR",
            "bankOrProvider": "Ethio Telecom Telebirr",
            "accountName": "Selam Weaving",
            "accountNumber": "0911998877",
            "isDefault": True,
        },
    )
    assert acct.status_code == 201
    client.post("/api/v1/auth/logout")

    # 2. Customer sends an enquiry + places order + verifies payment -> triggers Admin alerts
    enq = client.post(
        "/api/v1/artisans/selam-weaving-studio/enquiries",
        json={
            "name": "Hanna Buyer",
            "email": "hanna.enquiry@example.com",
            "message": "Do you offer custom weaving dimensions for dining throws?",
        },
    )
    assert enq.status_code == 201
    enquiry_id = enq.json()["id"]

    # 3. Admin inspects seller payout summary (masked), answers/closes enquiry, checks notifications
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    sellers = client.get("/api/v1/admin/sellers?status=APPROVED&q=selam").json()["items"]
    selam = next(s for s in sellers if s["slug"] == "selam-weaving-studio")
    assert len(selam["payoutAccountsSummary"]) == 1
    masked = selam["payoutAccountsSummary"][0]["maskedAccountNumber"]
    assert masked.endswith("8877") and "0911998877" not in masked

    enq_update = client.patch(
        f"/api/v1/admin/enquiries/{enquiry_id}",
        json={
            "status": "ANSWERED",
            "reply": "Marketplace support confirmed custom sizes are available upon request.",
        },
    )
    assert enq_update.status_code == 200
    assert enq_update.json()["status"] == "ANSWERED"
    assert "Marketplace support confirmed" in (enq_update.json()["reply"] or "")

    notifs = client.get("/api/v1/admin/notifications?kind=ENQUIRY_CREATED").json()
    assert notifs["total"] == 1
    assert notifs["items"][0]["href"] == "/admin/enquiries"

    audits = client.get("/api/v1/admin/audit-logs?entityType=Enquiry").json()["items"]
    assert any(
        a["action"] == "enquiry.admin_update" and a["entityId"] == enquiry_id for a in audits
    )

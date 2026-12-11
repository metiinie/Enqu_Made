from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
import sqlalchemy as sa
from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session, sessionmaker

from app.core.cache import invalidate_public_cache
from app.core.config import AppSettings, get_settings
from app.core.dates import now_utc
from app.core.errors import AppError, ProviderAppError
from app.core.exceptions import ConflictError, ValidationAppError
from app.core.ratelimit import check_db_rate_limit, extract_client_ip, reset_rate_limits
from app.core.security import hash_password
from app.db.session import get_db, unit_of_work
from app.jobs import reconcile_payments, send_emails
from app.main import app, validate_production_config
from app.models import Base
from app.models.catalogue import Category, Product
from app.models.commerce import DeliveryZone, Order, OrderEvent, OrderItem, Payment, Refund
from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    OutboxStatus,
    PaymentStatus,
    ProductStatus,
    RefundKind,
    RefundStatus,
    Role,
    SellerStatus,
    UserStatus,
)
from app.models.platform import AuditLog, EmailOutbox
from app.models.seller import SellerProfile
from app.models.user import Address, User
from app.providers.mail import console as console_mailer_module
from app.providers.payments import get_payment_provider, mock_payment_provider
from app.providers.payments.types import (
    CheckoutInput,
    CheckoutResult,
    PaymentProvider,
    VerifyResult,
    WebhookParseResult,
)
from app.providers.storage import LocalStorageAdapter, get_storage
from app.schemas.catalogue import ProductImageInput
from app.schemas.seller import SellerShopUpdateRequest
from app.services import inventory as inventory_service
from app.services import payments as payments_service
from app.services import settings as settings_service
from app.services.orders import _generate_order_number

_TEST_PASSWORD = "StrongAuditPass!2026"


@dataclass
class AuditEnv:
    client: TestClient
    session_factory: sessionmaker[Session]
    storage_dir: Path
    admin_id: str
    seller_a_user_id: str
    seller_a_id: str
    seller_b_user_id: str
    seller_b_id: str
    customer_a_id: str
    customer_b_id: str
    address_a_id: str
    address_b_id: str
    category_id: str
    zone_id: str
    product_a_id: str
    product_b_id: str


@pytest.fixture()
def audit_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[AuditEnv, None, None]:
    db_file = tmp_path / "audit_regressions.db"
    engine = sa.create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 15.0},
    )

    @sa.event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_conn: Any, _rec: Any) -> None:
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA synchronous=NORMAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA busy_timeout=15000")
        cur.close()

    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    reset_rate_limits()
    mock_payment_provider.clear()
    settings_service.invalidate_settings_cache()
    invalidate_public_cache()

    storage_adapter = LocalStorageAdapter(root_dir=tmp_path / "storage")

    def _override_get_db() -> Generator[Session, None, None]:
        yield from unit_of_work(factory)

    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_storage] = lambda: storage_adapter

    with factory() as db:
        from app.db.seed import seed_phase1

        seed_phase1(db, admin_only=False)
        admin = db.execute(sa.select(User).where(User.role == Role.ADMIN)).scalar_one()
        cat = db.execute(sa.select(Category).limit(1)).scalar_one()
        zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.ilike("Addis%")).limit(1)
        ).scalar_one()
        zone.fee_minor = 2_500

        pwd_hash = hash_password(_TEST_PASSWORD)
        admin.password_hash = pwd_hash
        seller_a_user = User(
            email="seller-a@audit.et",
            name="Seller Alpha",
            password_hash=pwd_hash,
            role=Role.SELLER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        seller_b_user = User(
            email="seller-b@audit.et",
            name="Seller Beta",
            password_hash=pwd_hash,
            role=Role.SELLER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        customer_a = User(
            email="buyer-a@audit.et",
            name="Buyer Alpha",
            password_hash=pwd_hash,
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        customer_b = User(
            email="buyer-b@audit.et",
            name="Buyer Beta",
            password_hash=pwd_hash,
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now_utc(),
        )
        db.add_all([seller_a_user, seller_b_user, customer_a, customer_b])
        db.flush()

        seller_a = SellerProfile(
            user_id=seller_a_user.id,
            shop_name="Alpha Woven Studio",
            slug="alpha-woven-studio",
            city="Addis Ababa",
            status=SellerStatus.APPROVED,
            approved_at=now_utc(),
            verified_at=now_utc(),
        )
        seller_b = SellerProfile(
            user_id=seller_b_user.id,
            shop_name="Beta Clay Works",
            slug="beta-clay-works",
            city="Addis Ababa",
            status=SellerStatus.APPROVED,
            approved_at=now_utc(),
            verified_at=now_utc(),
        )
        db.add_all([seller_a, seller_b])
        db.flush()

        product_a = Product(
            seller_id=seller_a.id,
            category_id=cat.id,
            title="Handwoven Netela Wrap",
            slug="handwoven-netela-wrap",
            description="Fine cotton netela handwoven on traditional looms.",
            price_minor=10_000,
            stock=5,
            status=ProductStatus.PUBLISHED,
            published_at=now_utc(),
        )
        product_b = Product(
            seller_id=seller_b.id,
            category_id=cat.id,
            title="Black Clay Jebena",
            slug="black-clay-jebena",
            description="Hand-burnished Ethiopian terracotta coffee pot.",
            price_minor=20_000,
            stock=5,
            status=ProductStatus.PUBLISHED,
            published_at=now_utc(),
        )
        addr_a = Address(
            user_id=customer_a.id,
            label="Home",
            full_name="Buyer Alpha",
            phone="+251911000001",
            city="Addis Ababa",
            sub_city="Bole",
            line1="Bole Road 12",
            is_default=True,
        )
        addr_b = Address(
            user_id=customer_b.id,
            label="Home",
            full_name="Buyer Beta",
            phone="+251911000002",
            city="Addis Ababa",
            sub_city="Yeka",
            line1="Yeka Street 8",
            is_default=True,
        )
        db.add_all([product_a, product_b, addr_a, addr_b])
        db.commit()

        env_obj = AuditEnv(
            client=TestClient(app),
            session_factory=factory,
            storage_dir=tmp_path / "storage",
            admin_id=admin.id,
            seller_a_user_id=seller_a_user.id,
            seller_a_id=seller_a.id,
            seller_b_user_id=seller_b_user.id,
            seller_b_id=seller_b.id,
            customer_a_id=customer_a.id,
            customer_b_id=customer_b.id,
            address_a_id=addr_a.id,
            address_b_id=addr_b.id,
            category_id=cat.id,
            zone_id=zone.id,
            product_a_id=product_a.id,
            product_b_id=product_b.id,
        )

    try:
        yield env_obj
    finally:
        app.dependency_overrides.clear()
        mock_payment_provider.clear()
        reset_rate_limits()
        settings_service.invalidate_settings_cache()
        invalidate_public_cache()
        engine.dispose()


def _login(client: TestClient, email: str) -> None:
    csrf_res = client.get("/api/v1/auth/csrf")
    assert csrf_res.status_code == 200
    token = csrf_res.json()["csrfToken"]
    client.headers.update({"Origin": "http://localhost:3000", "X-CSRF-Token": token})
    res = client.post("/api/v1/auth/login", json={"email": email, "password": _TEST_PASSWORD})
    assert res.status_code == 200, res.text


def _add_and_checkout(
    client: TestClient,
    *,
    email: str,
    address_id: str,
    items: list[tuple[str, int]],
    idempotency_key: str,
) -> dict[str, Any]:
    _login(client, email)
    client.delete("/api/v1/cart")
    for product_id, qty in items:
        put_res = client.put(f"/api/v1/cart/items/{product_id}", json={"quantity": qty})
        assert put_res.status_code == 200, put_res.text
    chk_res = client.post(
        "/api/v1/checkout",
        json={"addressId": address_id, "idempotencyKey": idempotency_key},
    )
    assert chk_res.status_code == 201, chk_res.text
    return dict(chk_res.json())


def _send_mock_webhook(client: TestClient, tx_ref: str) -> Any:
    payload = json.dumps({"txRef": tx_ref}).encode("utf-8")
    sig = mock_payment_provider.sign_webhook_payload(payload)
    return client.post(
        "/api/v1/payments/webhook/mock",
        content=payload,
        headers={
            "Content-Type": "application/json",
            "X-Mock-Signature": sig,
        },
    )


def test_postgres_for_update_sql_has_no_outer_join(audit_env: AuditEnv) -> None:
    """Confirm PostgreSQL FOR UPDATE queries in payments and expiry emit zero outer joins."""
    chk = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 1)],
        idempotency_key="pg-sql-check-1",
    )
    tx_ref = chk["txRef"]
    mock_payment_provider.set_mock_outcome(tx_ref, status="SUCCESS")

    captured_for_update_sql: list[str] = []

    pg_dialect = postgresql.dialect()  # type: ignore[no-untyped-call]

    def _capture_pg_sql(orm_exec_state: Any) -> None:
        stmt = orm_exec_state.statement
        if isinstance(stmt, sa.Select) and getattr(stmt, "_for_update_arg", None) is not None:
            sql_text = str(stmt.compile(dialect=pg_dialect))
            captured_for_update_sql.append(sql_text)

    with audit_env.session_factory() as db:
        sa.event.listen(db, "do_orm_execute", _capture_pg_sql)
        try:
            payments_service.confirm_payment(
                db,
                tx_ref=tx_ref,
                provider=mock_payment_provider,
                mailer=console_mailer_module.console_mailer,
            )
            db.commit()
        finally:
            sa.event.remove(db, "do_orm_execute", _capture_pg_sql)

    assert len(captured_for_update_sql) >= 2
    for sql_text in captured_for_update_sql:
        upper = sql_text.upper()
        assert "FOR UPDATE" in upper
        assert "OUTER JOIN" not in upper

    # Repeat capture for expire_stale_reservations (`with_for_update(skip_locked=True)`)
    chk_exp = _add_and_checkout(
        audit_env.client,
        email="buyer-b@audit.et",
        address_id=audit_env.address_b_id,
        items=[(audit_env.product_b_id, 1)],
        idempotency_key="pg-sql-check-2",
    )
    with audit_env.session_factory() as db:
        ord_exp = db.get(Order, chk_exp["orderId"])
        assert ord_exp is not None
        ord_exp.reserved_until = now_utc() - timedelta(minutes=1)
        db.commit()

    captured_expiry_sql: list[str] = []

    def _capture_expiry_pg_sql(orm_exec_state: Any) -> None:
        stmt = orm_exec_state.statement
        if isinstance(stmt, sa.Select):
            # Emulate PostgreSQL branch (`with_for_update(skip_locked=True)`) SQL shape
            pg_stmt = stmt
            if getattr(pg_stmt, "_for_update_arg", None) is None and "reserved_until" in str(stmt):
                pg_stmt = pg_stmt.with_for_update(skip_locked=True)
            sql_text = str(pg_stmt.compile(dialect=pg_dialect))
            if "FOR UPDATE" in sql_text.upper():
                captured_expiry_sql.append(sql_text)

    with audit_env.session_factory() as db:
        sa.event.listen(db, "do_orm_execute", _capture_expiry_pg_sql)
        try:
            expired = inventory_service.expire_stale_reservations(db)
            db.commit()
        finally:
            sa.event.remove(db, "do_orm_execute", _capture_expiry_pg_sql)

    assert expired == 1
    assert captured_expiry_sql
    for sql_text in captured_expiry_sql:
        assert "OUTER JOIN" not in sql_text.upper()


def test_concurrent_last_item_checkout_and_duplicate_idempotency(audit_env: AuditEnv) -> None:
    """Two customers racing for the last stock=1 unit must result in 1 order and 0 oversell."""
    with audit_env.session_factory() as db:
        prod = db.get(Product, audit_env.product_a_id)
        assert prod is not None
        prod.stock = 1
        db.commit()

    client_a = TestClient(app)
    client_b = TestClient(app)
    _login(client_a, "buyer-a@audit.et")
    _login(client_b, "buyer-b@audit.et")
    put_a = client_a.put(f"/api/v1/cart/items/{audit_env.product_a_id}", json={"quantity": 1})
    put_b = client_b.put(f"/api/v1/cart/items/{audit_env.product_a_id}", json={"quantity": 1})
    assert put_a.status_code == 200
    assert put_b.status_code == 200

    barrier = threading.Barrier(2)

    def _race_checkout(client: TestClient, address_id: str, key: str) -> tuple[int, dict[str, Any]]:
        barrier.wait(timeout=5)
        res = client.post(
            "/api/v1/checkout",
            json={"addressId": address_id, "idempotencyKey": key},
        )
        return res.status_code, dict(res.json())

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(_race_checkout, client_a, audit_env.address_a_id, "race-key-a")
        fut_b = pool.submit(_race_checkout, client_b, audit_env.address_b_id, "race-key-b")
        status_a, body_a = fut_a.result(timeout=15)
        status_b, body_b = fut_b.result(timeout=15)

    statuses = sorted([status_a, status_b])
    assert statuses == [201, 409], (body_a, body_b)
    err_body = body_a if status_a == 409 else body_b
    assert err_body["error"]["code"] == "STOCK_INSUFFICIENT"

    with audit_env.session_factory() as db:
        prod_after = db.get(Product, audit_env.product_a_id)
        assert prod_after is not None
        assert prod_after.stock == 0
        orders = list(db.scalars(sa.select(Order)).all())
        assert len(orders) == 1

    # Duplicate checkout with identical idempotency key returns same order without double reserve
    winner_client = client_a if status_a == 201 else client_b
    winner_addr = audit_env.address_a_id if status_a == 201 else audit_env.address_b_id
    winner_key = "race-key-a" if status_a == 201 else "race-key-b"
    winner_order_id = (body_a if status_a == 201 else body_b)["orderId"]

    dup_same = winner_client.post(
        "/api/v1/checkout",
        json={"addressId": winner_addr, "idempotencyKey": winner_key},
    )
    assert dup_same.status_code == 201
    assert dup_same.json()["orderId"] == winner_order_id

    dup_conflict = winner_client.post(
        "/api/v1/checkout",
        json={
            "addressId": winner_addr,
            "idempotencyKey": winner_key,
            "customerNote": "Changed note breaks key",
        },
    )
    assert dup_conflict.status_code == 409
    assert dup_conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    # Enforce checkout.maxPendingOrders when buyer tries opening extra unpaid orders
    with audit_env.session_factory() as db:
        settings_service.update_setting(
            db, key="checkout.maxPendingOrders", raw_value=1, actor_id=audit_env.admin_id
        )
        prod_b = db.get(Product, audit_env.product_b_id)
        assert prod_b is not None
        prod_b.stock = 5
        db.commit()

    put_max = winner_client.put(
        f"/api/v1/cart/items/{audit_env.product_b_id}", json={"quantity": 1}
    )
    assert put_max.status_code == 200
    over_max = winner_client.post(
        "/api/v1/checkout",
        json={"addressId": winner_addr, "idempotencyKey": "over-max-pending"},
    )
    assert over_max.status_code == 409
    assert over_max.json()["error"]["code"] == "MAX_PENDING_ORDERS_REACHED"


def test_failed_multi_step_checkout_rolls_back_reserved_stock(audit_env: AuditEnv) -> None:
    """Partial stock exhaustion and payment gateway failures roll back all stock decrements."""
    _login(audit_env.client, "buyer-a@audit.et")
    with audit_env.session_factory() as db:
        prod_a = db.get(Product, audit_env.product_a_id)
        prod_b = db.get(Product, audit_env.product_b_id)
        assert prod_a is not None and prod_b is not None
        prod_a.stock = 5
        prod_b.stock = 2
        db.commit()

    # Put valid qty in cart, then reduce prod_b stock below cart qty so step 2 fails after step 1
    cart_a = audit_env.client.put(
        f"/api/v1/cart/items/{audit_env.product_a_id}", json={"quantity": 2}
    )
    cart_b = audit_env.client.put(
        f"/api/v1/cart/items/{audit_env.product_b_id}", json={"quantity": 2}
    )
    assert cart_a.status_code == 200
    assert cart_b.status_code == 200

    with audit_env.session_factory() as db:
        prod_b = db.get(Product, audit_env.product_b_id)
        assert prod_b is not None
        prod_b.stock = 1
        db.commit()

    fail_stock = audit_env.client.post(
        "/api/v1/checkout",
        json={"addressId": audit_env.address_a_id, "idempotencyKey": "rollback-stock-fail"},
    )
    assert fail_stock.status_code == 409
    assert fail_stock.json()["error"]["code"] == "STOCK_INSUFFICIENT"

    with audit_env.session_factory() as db:
        assert db.get(Product, audit_env.product_a_id).stock == 5  # type: ignore[union-attr]
        assert db.get(Product, audit_env.product_b_id).stock == 1  # type: ignore[union-attr]
        assert list(db.scalars(sa.select(Order)).all()) == []

    # Fix prod_b stock and simulate payment provider HTTP failure during checkout creation
    with audit_env.session_factory() as db:
        db.get(Product, audit_env.product_b_id).stock = 5  # type: ignore[union-attr]
        db.commit()

    class _OutageProvider:
        name = "mock"

        def create_checkout(self, payload: CheckoutInput) -> CheckoutResult:
            raise ProviderAppError("Upstream Chapa timeout")

        def verify(self, tx_ref: str) -> VerifyResult:
            raise ProviderAppError("Upstream Chapa timeout")

        def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult:
            return WebhookParseResult(tx_ref="", signature_valid=False, raw={})

        def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, Any]]:
            return False, {}

    app.dependency_overrides[get_payment_provider] = lambda: _OutageProvider()
    try:
        fail_gateway = audit_env.client.post(
            "/api/v1/checkout",
            json={"addressId": audit_env.address_a_id, "idempotencyKey": "rollback-gateway-fail"},
        )
        assert fail_gateway.status_code == 502
    finally:
        app.dependency_overrides.pop(get_payment_provider, None)

    with audit_env.session_factory() as db:
        assert db.get(Product, audit_env.product_a_id).stock == 5  # type: ignore[union-attr]
        assert db.get(Product, audit_env.product_b_id).stock == 5  # type: ignore[union-attr]
        assert list(db.scalars(sa.select(Order)).all()) == []


def test_repeated_and_late_payment_webhooks(audit_env: AuditEnv) -> None:
    """Verify idempotent webhooks (even post-cancel) and strict late-payment rejection."""
    # 1. Paid -> pre-dispatch cancelled -> delayed duplicate webhook must stay idempotent 200
    chk1 = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 1)],
        idempotency_key="webhook-repeat-1",
    )
    tx1 = chk1["txRef"]
    mock_payment_provider.set_mock_outcome(tx1, status="SUCCESS")

    wh1 = _send_mock_webhook(audit_env.client, tx1)
    assert wh1.status_code == 200
    assert wh1.json()["orderStatus"] == "PAID"

    wh1_dup = _send_mock_webhook(audit_env.client, tx1)
    assert wh1_dup.status_code == 200

    cancel_res = audit_env.client.post(f"/api/v1/account/orders/{chk1['orderId']}/cancel")
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "CANCELLED"

    wh1_after_cancel = _send_mock_webhook(audit_env.client, tx1)
    assert wh1_after_cancel.status_code == 200
    assert wh1_after_cancel.json()["orderStatus"] == "CANCELLED"

    # 2. Expired unpaid order receiving late SUCCESS webhook stays EXPIRED & logs NOTE_ADDED
    chk2 = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 2)],
        idempotency_key="webhook-late-exp",
    )
    tx2 = chk2["txRef"]
    with audit_env.session_factory() as db:
        o2 = db.get(Order, chk2["orderId"])
        assert o2 is not None
        o2.reserved_until = now_utc() - timedelta(minutes=2)
        db.commit()

    cron_exp = audit_env.client.post(
        "/api/v1/cron/expire-reservations",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert cron_exp.status_code == 200
    assert cron_exp.json()["expiredOrders"] == 1

    mock_payment_provider.set_mock_outcome(tx2, status="SUCCESS")
    late_wh = _send_mock_webhook(audit_env.client, tx2)
    assert late_wh.status_code == 409
    assert late_wh.json()["error"]["code"] == "ORDER_NOT_PAYABLE"

    with audit_env.session_factory() as db:
        o2_after = db.get(Order, chk2["orderId"])
        assert o2_after is not None
        assert o2_after.status == OrderStatus.EXPIRED
        assert db.get(Product, audit_env.product_a_id).stock == 5  # type: ignore[union-attr]
        notes = list(
            db.scalars(
                sa.select(OrderEvent).where(
                    OrderEvent.order_id == chk2["orderId"],
                    OrderEvent.type == OrderEventType.NOTE_ADDED,
                )
            ).all()
        )
        assert len(notes) == 1

    # Calling confirm_payment with mismatched provider name fails cleanly
    with audit_env.session_factory() as db:
        with pytest.raises(ConflictError) as exc_info:
            payments_service.confirm_payment(
                db,
                tx_ref=tx2,
                provider=mock_payment_provider,
                mailer=console_mailer_module.console_mailer,
                expected_provider="chapa",
            )
        assert exc_info.value.code == "PAYMENT_PROVIDER_MISMATCH"


def test_pre_dispatch_cancel_and_sla_pending_manual_refund_then_mark_processed(
    audit_env: AuditEnv,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Failed gateway refunds leave refunded_minor=0 so mark-processed settles cleanly once."""
    chk1 = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 1)],
        idempotency_key="manual-cancel-1",
    )
    tx1 = chk1["txRef"]
    mock_payment_provider.set_mock_outcome(tx1, status="SUCCESS")
    assert _send_mock_webhook(audit_env.client, tx1).status_code == 200

    # Simulate provider outage/unsupported auto-refund during pre-dispatch customer cancel
    monkeypatch.setattr(mock_payment_provider, "refund", lambda _ref, _amt: (False, {}))
    cancel1 = audit_env.client.post(f"/api/v1/account/orders/{chk1['orderId']}/cancel")
    assert cancel1.status_code == 200
    assert cancel1.json()["status"] == "CANCELLED"

    # Re-cancelling is blocked cleanly without duplicating refunds or stock
    cancel_dup = audit_env.client.post(f"/api/v1/account/orders/{chk1['orderId']}/cancel")
    assert cancel_dup.status_code == 409
    assert cancel_dup.json()["error"]["code"] == "INVALID_STATE_TRANSITION"

    with audit_env.session_factory() as db:
        refunds1 = list(
            db.scalars(sa.select(Refund).where(Refund.order_id == chk1["orderId"])).all()
        )
        assert len(refunds1) == 2
        assert all(r.status == RefundStatus.PENDING_MANUAL for r in refunds1)
        item_row = db.scalars(
            sa.select(OrderItem).where(OrderItem.order_id == chk1["orderId"])
        ).one()
        assert item_row.refunded_minor == 0
        assert item_row.refunded_quantity == 0
        item_ref_id = next(r.id for r in refunds1 if r.kind == RefundKind.ITEM)
        fee_ref_id = next(r.id for r in refunds1 if r.kind == RefundKind.DELIVERY_FEE)

    # Admin marks both PENDING_MANUAL refunds as processed -> succeeds cleanly
    _login(audit_env.client, "admin@enkumade.et")
    mark_item = audit_env.client.post(
        f"/api/v1/admin/refunds/{item_ref_id}/mark-processed",
        json={"referenceNote": "MANUAL-BANK-001", "restock": False},
    )
    assert mark_item.status_code == 200, mark_item.text
    assert mark_item.json()["status"] == "PROCESSED"

    # Duplicate mark-processed rejects 409
    mark_dup = audit_env.client.post(
        f"/api/v1/admin/refunds/{item_ref_id}/mark-processed",
        json={"referenceNote": "DUP"},
    )
    assert mark_dup.status_code == 409

    mark_fee = audit_env.client.post(
        f"/api/v1/admin/refunds/{fee_ref_id}/mark-processed",
        json={"referenceNote": "MANUAL-BANK-002"},
    )
    assert mark_fee.status_code == 200
    assert mark_fee.json()["status"] == "PROCESSED"

    # Repeat test for SLA expiry job (`expire_unaccepted_shipments`)
    chk2 = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_b_id, 1)],
        idempotency_key="manual-sla-2",
    )
    tx2 = chk2["txRef"]
    mock_payment_provider.set_mock_outcome(tx2, status="SUCCESS")
    assert _send_mock_webhook(audit_env.client, tx2).status_code == 200

    with audit_env.session_factory() as db:
        o2 = db.get(Order, chk2["orderId"])
        assert o2 is not None
        for s in o2.shipments:
            s.created_at = now_utc() - timedelta(hours=72)
        db.commit()

    sla_res = audit_env.client.post(
        "/api/v1/cron/expire-unaccepted",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert sla_res.status_code == 200
    assert sla_res.json()["processed"] == 1

    # Second SLA cron run is a no-op
    sla_retry = audit_env.client.post(
        "/api/v1/cron/expire-unaccepted",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert sla_retry.status_code == 200
    assert sla_retry.json()["processed"] == 0

    with audit_env.session_factory() as db:
        sla_item_ref = db.scalars(
            sa.select(Refund).where(
                Refund.order_id == chk2["orderId"],
                Refund.kind == RefundKind.ITEM,
            )
        ).one()
        assert sla_item_ref.status == RefundStatus.PENDING_MANUAL
        sla_ref_id = sla_item_ref.id

    _login(audit_env.client, "admin@enkumade.et")
    sla_mark = audit_env.client.post(
        f"/api/v1/admin/refunds/{sla_ref_id}/mark-processed",
        json={"referenceNote": "SLA-MANUAL-1"},
    )
    assert sla_mark.status_code == 200, sla_mark.text
    assert sla_mark.json()["status"] == "PROCESSED"


def test_multi_seller_delivery_refunds_and_cumulative_fee_and_restock_cap(
    audit_env: AuditEnv,
) -> None:
    """Multi-seller cancellations refund both shipment fees; partial refunds preserve fee rate."""
    chk_multi = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 1), (audit_env.product_b_id, 1)],
        idempotency_key="multi-seller-cancel",
    )
    tx_multi = chk_multi["txRef"]
    mock_payment_provider.set_mock_outcome(tx_multi, status="SUCCESS")
    assert _send_mock_webhook(audit_env.client, tx_multi).status_code == 200

    order_id = chk_multi["orderId"]
    ship_by_seller = {s["sellerId"]: s["id"] for s in chk_multi["order"]["shipments"]}
    item_b_id = next(
        i["id"] for i in chk_multi["order"]["items"] if i["sellerId"] == audit_env.seller_b_id
    )

    _login(audit_env.client, "seller-a@audit.et")
    cancel_a = audit_env.client.post(
        f"/api/v1/seller/orders/{ship_by_seller[audit_env.seller_a_id]}/transition",
        json={"to": "CANCELLED", "note": "Out of dye"},
    )
    assert cancel_a.status_code == 200

    _login(audit_env.client, "seller-b@audit.et")
    cancel_b = audit_env.client.post(
        f"/api/v1/seller/orders/{order_id}/items/{item_b_id}/status",
        json={"status": "CANCELLED", "note": "Kiln repair"},
    )
    assert cancel_b.status_code == 200

    with audit_env.session_factory() as db:
        fee_refunds = list(
            db.scalars(
                sa.select(Refund).where(
                    Refund.order_id == order_id,
                    Refund.kind == RefundKind.DELIVERY_FEE,
                )
            ).all()
        )
        assert len(fee_refunds) == 2
        assert sum(r.amount_minor for r in fee_refunds) == 5_000

    # Partial refund cumulative fee stability after commission rate changes + bounded restock
    with audit_env.session_factory() as db:
        settings_service.update_setting(
            db, key="fees.commissionBps", raw_value=1000, actor_id=audit_env.admin_id
        )
        db.commit()

    chk_qty = _add_and_checkout(
        audit_env.client,
        email="buyer-b@audit.et",
        address_id=audit_env.address_b_id,
        items=[(audit_env.product_a_id, 3)],
        idempotency_key="partial-fee-stable",
    )
    tx_qty = chk_qty["txRef"]
    mock_payment_provider.set_mock_outcome(tx_qty, status="SUCCESS")
    assert _send_mock_webhook(audit_env.client, tx_qty).status_code == 200

    qty_order_id = chk_qty["orderId"]
    qty_item_id = chk_qty["order"]["items"][0]["id"]
    with audit_env.session_factory() as db:
        # Stock started at 5; sold 1 in chk_multi (cancelled & restocked +1 -> 5); sold 3 -> stock 2
        assert db.get(Product, audit_env.product_a_id).stock == 2  # type: ignore[union-attr]
        assert db.get(OrderItem, qty_item_id).platform_fee_minor == 3_000  # type: ignore[union-attr]

    # Admin changes platform commission from 10% (1000 bps) to 25% (2500 bps) AFTER payment
    _login(audit_env.client, "admin@enkumade.et")
    set_fee = audit_env.client.put(
        "/api/v1/admin/settings/fees.commissionBps", json={"value": 2500}
    )
    assert set_fee.status_code == 200

    ref1 = audit_env.client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": qty_order_id,
            "orderItemId": qty_item_id,
            "kind": "ITEM",
            "reasonCode": "DAMAGED",
            "amountMinor": 11_000,
            "reason": "1 of 3 defective",
            "restock": True,
        },
    )
    assert ref1.status_code == 201, ref1.text

    ref2 = audit_env.client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": qty_order_id,
            "orderItemId": qty_item_id,
            "kind": "ITEM",
            "reasonCode": "DAMAGED",
            "amountMinor": 11_000,
            "reason": "2 of 3 damaged",
            "restock": True,
        },
    )
    assert ref2.status_code == 201, ref2.text

    with audit_env.session_factory() as db:
        oi = db.get(OrderItem, qty_item_id)
        assert oi is not None
        assert oi.refunded_minor == 22_000
        # 10% snapshotted markup on remaining 1 of 3 units = 1_000 (NOT 25% from changed setting)
        assert oi.platform_fee_minor == 1_000
        # +1 unit on ref1 + 1 unit on ref2 -> stock 2 + 2 = 4 (NOT 2 + 3 + 3 = 8)
        assert db.get(Product, audit_env.product_a_id).stock == 4  # type: ignore[union-attr]

    # Delivery fee refund exceeding order.delivery_fee_minor is blocked
    over_deliv = audit_env.client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": qty_order_id,
            "kind": "DELIVERY_FEE",
            "reasonCode": "OTHER",
            "amountMinor": 3_000,
            "reason": "Over delivery refund",
        },
    )
    assert over_deliv.status_code == 409
    assert over_deliv.json()["error"]["code"] == "REFUND_EXCEEDS_DELIVERY_FEE"


def test_payout_duplicate_items_rejected_and_partial_advance_reconciles(
    audit_env: AuditEnv,
) -> None:
    """Duplicate orderItemIds are rejected 422; partial amountMinor payouts settle cleanly later."""
    with audit_env.session_factory() as db:
        settings_service.update_setting(
            db, key="payouts.holdDays", raw_value=0, actor_id=audit_env.admin_id
        )
        o1 = Order(
            order_number=_generate_order_number(db),
            customer_id=audit_env.customer_a_id,
            status=OrderStatus.COMPLETED,
            payment_status=PaymentStatus.SUCCESS,
            subtotal_minor=30_000,
            delivery_fee_minor=0,
            discount_minor=0,
            total_minor=30_000,
            currency="ETB",
            shipping_address={"city": "Addis Ababa", "line1": "Bole 1"},
            placed_at=now_utc() - timedelta(days=2),
        )
        db.add(o1)
        db.flush()
        oi1 = OrderItem(
            order_id=o1.id,
            product_id=audit_env.product_a_id,
            seller_id=audit_env.seller_a_id,
            title_snapshot="Weave 1",
            unit_price_minor=10_000,
            quantity=1,
            status=ItemStatus.DELIVERED,
            delivered_at=now_utc() - timedelta(days=1),
            platform_fee_minor=1_000,  # 9_000 net
        )
        oi2 = OrderItem(
            order_id=o1.id,
            product_id=audit_env.product_a_id,
            seller_id=audit_env.seller_a_id,
            title_snapshot="Weave 2",
            unit_price_minor=20_000,
            quantity=1,
            status=ItemStatus.DELIVERED,
            delivered_at=now_utc() - timedelta(hours=12),
            platform_fee_minor=2_000,  # 18_000 net
        )
        db.add_all([oi1, oi2])
        db.commit()
        oi1_id, oi2_id = oi1.id, oi2.id

    _login(audit_env.client, "admin@enkumade.et")
    dup_req = audit_env.client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": audit_env.seller_a_id,
            "orderItemIds": [oi1_id, oi1_id],
            "method": "TELEBIRR",
        },
    )
    assert dup_req.status_code == 422

    # Partial payout of 12_000 (out of 27_000 total) settles oi1 (9_000) + advance (3_000)
    p1 = audit_env.client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": audit_env.seller_a_id,
            "amountMinor": 12_000,
            "method": "BANK_TRANSFER",
            "reference": "ADV-1",
            "markPaid": True,
        },
    )
    assert p1.status_code == 201, p1.text
    assert p1.json()["amountMinor"] == 12_000
    assert len(p1.json()["items"]) == 2

    # Remaining auto-payout settles oi2 (18_000) - prior advance (3_000) = 15_000
    p2 = audit_env.client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": audit_env.seller_a_id,
            "method": "BANK_TRANSFER",
            "reference": "FINAL-2",
            "markPaid": True,
        },
    )
    assert p2.status_code == 201, p2.text
    assert p2.json()["amountMinor"] == 15_000
    item_ids_in_p2 = {row["orderItemId"] for row in p2.json()["items"]}
    assert oi2_id in item_ids_in_p2

    p3 = audit_env.client.post(
        "/api/v1/admin/payouts",
        json={"sellerId": audit_env.seller_a_id, "method": "BANK_TRANSFER"},
    )
    assert p3.status_code == 409
    assert p3.json()["error"]["code"] == "NO_PAYABLE_ITEMS"

    _login(audit_env.client, "seller-a@audit.et")
    dash = audit_env.client.get("/api/v1/seller/dashboard")
    assert dash.status_code == 200
    assert dash.json()["availableBalanceMinor"] == 0
    assert dash.json()["paidPayoutsMinor"] == 27_000


def test_cross_tenant_isolation_admin_auth_and_shipment_order_scope(audit_env: AuditEnv) -> None:
    """Enforce 401/403 RBAC, 404 cross-tenant isolation, and admin shipment order_id check."""
    # Unauthenticated rejections
    assert audit_env.client.get("/api/v1/admin/overview").status_code == 401
    assert audit_env.client.get("/api/v1/seller/dashboard").status_code == 401
    assert audit_env.client.get("/api/v1/account/orders").status_code == 401
    assert audit_env.client.post("/api/v1/cron/expire-reservations").status_code == 403

    chk_a = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 1)],
        idempotency_key="idor-order-a",
    )
    mock_payment_provider.set_mock_outcome(chk_a["txRef"], status="SUCCESS")
    assert _send_mock_webhook(audit_env.client, chk_a["txRef"]).status_code == 200

    chk_b = _add_and_checkout(
        audit_env.client,
        email="buyer-b@audit.et",
        address_id=audit_env.address_b_id,
        items=[(audit_env.product_b_id, 1)],
        idempotency_key="idor-order-b",
    )
    mock_payment_provider.set_mock_outcome(chk_b["txRef"], status="SUCCESS")
    assert _send_mock_webhook(audit_env.client, chk_b["txRef"]).status_code == 200

    ship_a_id = chk_a["order"]["shipments"][0]["id"]
    item_a_id = chk_a["order"]["items"][0]["id"]

    # Buyer B cannot access Buyer A's order or admin/seller endpoints
    assert audit_env.client.get(f"/api/v1/account/orders/{chk_a['orderId']}").status_code == 404
    cancel_other = audit_env.client.post(f"/api/v1/account/orders/{chk_a['orderId']}/cancel")
    assert cancel_other.status_code == 404
    assert audit_env.client.get("/api/v1/admin/reports").status_code == 403
    assert audit_env.client.get("/api/v1/seller/dashboard").status_code == 403

    # Seller B cannot access Seller A's shipment, order item, or admin settings
    _login(audit_env.client, "seller-b@audit.et")
    assert audit_env.client.get(f"/api/v1/seller/orders/{chk_a['orderId']}").status_code == 404
    assert (
        audit_env.client.post(
            f"/api/v1/seller/orders/{ship_a_id}/transition",
            json={"to": "ACCEPTED"},
        ).status_code
        == 404
    )
    assert (
        audit_env.client.post(
            f"/api/v1/seller/orders/{chk_a['orderId']}/items/{item_a_id}/status",
            json={"status": "ACCEPTED"},
        ).status_code
        == 404
    )
    assert audit_env.client.get("/api/v1/admin/payouts").status_code == 403

    # Admin calling shipment transition with a mismatched order_id returns 404
    _login(audit_env.client, "admin@enkumade.et")
    bad_scope = audit_env.client.post(
        f"/api/v1/admin/orders/{chk_b['orderId']}/shipments/{ship_a_id}/transition",
        json={"to": "CANCELLED", "note": "Mismatch test"},
    )
    assert bad_scope.status_code == 404


def test_reconcile_payments_preserves_mismatch_and_recovers_after_outage(
    audit_env: AuditEnv,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Reconcile job keeps FAILED mismatches, skips transient errors, and recovers on retry."""
    chk_bad = _add_and_checkout(
        audit_env.client,
        email="buyer-a@audit.et",
        address_id=audit_env.address_a_id,
        items=[(audit_env.product_a_id, 1)],
        idempotency_key="recon-mismatch",
    )
    chk_outage = _add_and_checkout(
        audit_env.client,
        email="buyer-b@audit.et",
        address_id=audit_env.address_b_id,
        items=[(audit_env.product_b_id, 1)],
        idempotency_key="recon-outage",
    )
    tx_bad = chk_bad["txRef"]
    tx_outage = chk_outage["txRef"]

    with audit_env.session_factory() as db:
        for tx_ref in (tx_bad, tx_outage):
            p = db.scalars(sa.select(Payment).where(Payment.tx_ref == tx_ref)).one()
            p.created_at = now_utc() - timedelta(minutes=10)
        db.commit()

    # Mismatched amount on tx_bad, temporary outage on tx_outage
    mock_payment_provider.set_mock_outcome(tx_bad, status="SUCCESS", amount_minor=100)
    orig_verify = mock_payment_provider.verify

    class _FlakyProvider(PaymentProvider):
        name = "mock"

        def create_checkout(self, payload: CheckoutInput) -> CheckoutResult:
            return mock_payment_provider.create_checkout(payload)

        def verify(self, tx_ref: str) -> VerifyResult:
            if tx_ref == tx_outage:
                raise ProviderAppError("Temporary gateway error")
            return orig_verify(tx_ref)

        def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult:
            return mock_payment_provider.parse_webhook(headers, body)

        def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, Any]]:
            return mock_payment_provider.refund(provider_ref, amount_minor)

    import app.jobs.reconcile_payments as recon_mod

    monkeypatch.setattr(recon_mod, "get_payment_provider_by_name", lambda _name: _FlakyProvider())
    with audit_env.session_factory() as db:
        processed_1 = reconcile_payments.run_job(db)
        assert processed_1 == 0
        assert db.get(Order, chk_bad["orderId"]).status == OrderStatus.FAILED  # type: ignore[union-attr]
        assert db.get(Product, audit_env.product_a_id).stock == 5  # type: ignore[union-attr]
        assert db.get(Order, chk_outage["orderId"]).status == OrderStatus.PENDING_PAYMENT  # type: ignore[union-attr]

    # Gateway recovers -> retry reconcile_payments confirms tx_outage
    monkeypatch.undo()
    mock_payment_provider.set_mock_outcome(tx_outage, status="SUCCESS")
    with audit_env.session_factory() as db:
        processed_2 = reconcile_payments.run_job(db)
        assert processed_2 == 1
        assert db.get(Order, chk_outage["orderId"]).status == OrderStatus.PAID  # type: ignore[union-attr]

    # Email outbox retry survives transient mailer outage and sends on next cron pass
    class _FlakyMailer:
        def __init__(self) -> None:
            self.fail = True
            self.sent = 0

        def send(self, *, to: str, subject: str, text_body: str) -> None:
            if self.fail:
                raise RuntimeError("SMTP down")
            self.sent += 1

    flaky_mailer = _FlakyMailer()
    import app.jobs.send_emails as send_emails_mod

    monkeypatch.setattr(send_emails_mod, "get_mailer", lambda: flaky_mailer)
    with audit_env.session_factory() as db:
        assert send_emails.run_job(db) == 0
        outbox_rows = list(db.scalars(sa.select(EmailOutbox)).all())
        assert outbox_rows
        assert all(row.attempts >= 1 for row in outbox_rows)
        for row in outbox_rows:
            row.next_attempt_at = now_utc() - timedelta(seconds=1)
        db.commit()

    flaky_mailer.fail = False
    with audit_env.session_factory() as db:
        sent_count = send_emails.run_job(db)
        assert sent_count >= 1
        remaining = list(
            db.scalars(sa.select(EmailOutbox).where(EmailOutbox.status != OutboxStatus.SENT)).all()
        )
        assert remaining == []


def test_audit_log_nullable_actor_url_scheme_local_storage_ratelimit_prod_and_alembic(
    audit_env: AuditEnv,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify AuditLog nullable actor, media URLs, rate limiter, prod checks, and Alembic SQL."""
    # 1. System AuditLog(actor_id=None) round-trips through GET /admin/audit-logs
    with audit_env.session_factory() as db:
        db.add(
            AuditLog(
                actor_id=None,
                action="system.test",
                entity_type="System",
                entity_id="sys-1",
                details={"ok": True},
            )
        )
        db.commit()

    _login(audit_env.client, "admin@enkumade.et")
    audit_res = audit_env.client.get("/api/v1/admin/audit-logs")
    assert audit_res.status_code == 200, audit_res.text
    sys_logs = [it for it in audit_res.json()["items"] if it["action"] == "system.test"]
    assert len(sys_logs) == 1
    assert sys_logs[0]["actorId"] is None
    assert sys_logs[0]["actorName"] == "System"

    # 2. Image URL schema allow-list rejects XSS schemes and allows safe schemes
    for bad_url in ("javascript:alert(1)", "data:text/html,<script>", "//evil.example/x.png"):
        with pytest.raises(ValueError):
            ProductImageInput(url=bad_url)
        with pytest.raises(ValueError):
            SellerShopUpdateRequest(profile_image_url=bad_url)
    img_ok = ProductImageInput(url="/api/v1/uploads/public/products/ok.png")
    assert img_ok.url.startswith("/api/v1/")
    shop_ok = SellerShopUpdateRequest(cover_image_url="https://cdn.example.com/banner.webp")
    assert shop_ok.cover_image_url is not None

    # 3. LocalStorageAdapter sibling-prefix traversal check
    storage_root = tmp_path / "storage_check"
    (storage_root / "public_evil").mkdir(parents=True, exist_ok=True)
    adapter = LocalStorageAdapter(root_dir=storage_root)
    with pytest.raises(ValidationAppError):
        adapter._resolve_safe_path("public", "../public_evil/leak.txt")

    # 4. Atomic rate limiter enforces limit + extract_client_ip resists spoofed X-Forwarded-For
    with audit_env.session_factory() as db:
        check_db_rate_limit(db, key="unit:burst", limit=2, window_seconds=60)
        check_db_rate_limit(db, key="unit:burst", limit=2, window_seconds=60)
        with pytest.raises(AppError) as exc_rl:
            check_db_rate_limit(db, key="unit:burst", limit=2, window_seconds=60)
        assert exc_rl.value.status_code == 429

    class _Client:
        def __init__(self, host: str) -> None:
            self.host = host

    class _Req:
        def __init__(self, host: str, xff: str | None) -> None:
            self.client = _Client(host)
            self.headers = {"x-forwarded-for": xff} if xff is not None else {}

    assert extract_client_ip(_Req("127.0.0.1", "1.1.1.1, 198.51.100.22")) == "198.51.100.22"  # type: ignore[arg-type]
    assert extract_client_ip(_Req("203.0.113.5", "1.1.1.1")) == "203.0.113.5"  # type: ignore[arg-type]

    # 5. CSRF header Cache-Control + production config validation
    csrf_res = audit_env.client.get("/api/v1/auth/csrf")
    assert csrf_res.status_code == 200
    assert csrf_res.headers.get("cache-control") == "private, no-store"

    with pytest.raises(RuntimeError):
        validate_production_config(
            AppSettings(
                app_env="production",
                secret_key="change-me-in-production",
                cron_secret="prod-cron-secret-long-1234",
                encryption_key="prod-enc-key-long-1234",
                payment_provider="chapa",
            )
        )
    with pytest.raises(RuntimeError):
        validate_production_config(
            AppSettings(
                app_env="production",
                secret_key="prod-secret-key-long-1234",
                cron_secret="prod-cron-secret-long-1234",
                encryption_key="prod-enc-key-long-1234",
                payment_provider="mock",
            )
        )
    validate_production_config(
        AppSettings(
            app_env="production",
            secret_key="prod-secret-key-long-1234",
            cron_secret="prod-cron-secret-long-1234",
            encryption_key="prod-enc-key-long-1234",
            payment_provider="chapa",
            payment_provider_secret="chapa-secret-key",
            payment_webhook_secret="chapa-webhook-secret",
        )
    )

    # /checkout/mock-complete is blocked when app_env == production
    import app.api.v1.checkout as checkout_router_mod

    monkeypatch.setattr(
        checkout_router_mod,
        "get_settings",
        lambda: AppSettings(app_env="production", payment_provider="mock"),
    )
    _login(audit_env.client, "buyer-a@audit.et")
    mock_blocked = audit_env.client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": "tx_nonexistent", "outcome": "SUCCESS"},
    )
    assert mock_blocked.status_code == 403
    monkeypatch.undo()

    # 6. Fresh Alembic offline migration SQL succeeds and emits v2 DDL + triggers
    backend_dir = Path(__file__).resolve().parents[2]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    script = ScriptDirectory.from_config(alembic_cfg)
    assert script.get_current_head() == "0007_stored_media_blobs"

    proc = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head", "--sql"],
        cwd=str(backend_dir),
        env={**os.environ, "DATABASE_URL": "postgresql+psycopg://u:p@localhost:5432/db"},
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr
    assert "CREATE TABLE orders" in proc.stdout
    assert "CREATE INDEX IF NOT EXISTS ix_products_search_vector" in proc.stdout
    assert "trg_audit_logs_append_only" in proc.stdout
    assert "0003_batch3_money_columns" in proc.stdout
    assert "0004_seller_onboarding_columns" in proc.stdout
    assert "0005_order_item_base_price" in proc.stdout
    assert "0006_admin_notifications" in proc.stdout
    assert "0007_stored_media_blobs" in proc.stdout

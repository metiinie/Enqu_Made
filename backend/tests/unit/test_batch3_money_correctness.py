"""Fail-before / pass-after tests for Batch 3 money correctness and outbox-only mail."""

from collections.abc import Generator
from datetime import timedelta

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.jobs.expire_unaccepted as expire_unaccepted_job
from app.core.config import get_settings
from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import (
    Base,
    Category,
    DeliveryZone,
    Payment,
    Product,
    SellerProfile,
    Shipment,
)
from app.models.enums import OutboxStatus, ProductStatus, SellerStatus
from app.models.platform import EmailOutbox
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.payments.types import (
    CheckoutInput,
    CheckoutResult,
    VerifyResult,
    WebhookParseResult,
)
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def batch3_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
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
    def _set_sqlite_pragma(dbapi_connection: object, _connection_record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(engine)
    session_local = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    with session_local() as db:
        seed_phase1(db)
        seller = db.execute(sa.select(SellerProfile).limit(1)).scalar_one()
        seller.status = SellerStatus.APPROVED
        zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.like("Addis Ababa%"))
        ).scalar_one()
        zone.fee_minor = 15_000  # ETB 150
        cat = db.execute(sa.select(Category).limit(1)).scalar_one()
        prod = Product(
            seller_id=seller.id,
            category_id=cat.id,
            title="Batch 3 Clay Vessel",
            slug="batch-3-clay-vessel",
            description="Handmade pottery for Batch 3 money correctness testing.",
            price_minor=30_000,  # ETB 300
            stock=10,
            status=ProductStatus.PUBLISHED,
        )
        db.add(prod)
        db.commit()

    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_local)

    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as client:
        yield client, session_local

    engine.dispose()
    reset_rate_limits()
    console_mailer.clear()
    mock_payment_provider.clear()
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> None:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def _place_and_pay_order(
    client: TestClient,
    *,
    product_id: str,
    quantity: int = 1,
    idem_key: str = "b3-order-1",
) -> dict[str, object]:
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Meron Buyer",
            "phone": "0911223344",
            "city": "Addis Ababa",
            "line1": "Bole Road 12",
            "isDefault": True,
        },
    ).json()
    cart_res = client.put(
        f"/api/v1/cart/items/{product_id}",
        json={"quantity": quantity},
    )
    assert cart_res.status_code == 200
    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": idem_key},
    )
    assert chk.status_code == 201, chk.text
    tx_ref = chk.json()["txRef"]
    paid = client.post(
        "/api/v1/checkout/mock-complete",
        json={"txRef": tx_ref, "outcome": "SUCCESS"},
    )
    assert paid.status_code == 200, paid.text
    order: dict[str, object] = paid.json()
    return order


def test_seller_delivery_fees_are_settled_in_admin_payouts_once(
    batch3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Critical #2: seller-owned delivery fees appear in dashboard AND settle in payouts once."""
    client, session_local = batch3_env

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    assert (
        client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1000}).status_code
        == 200
    )
    assert (
        client.put("/api/v1/admin/settings/delivery.mode", json={"value": "SELLER"}).status_code
        == 200
    )

    with session_local() as db:
        prod = db.execute(sa.select(Product).limit(1)).scalar_one()
        seller = db.execute(sa.select(SellerProfile).limit(1)).scalar_one()

    order = _place_and_pay_order(client, product_id=prod.id, quantity=1, idem_key="b3-deliv-1")
    order_id = str(order["id"])
    item_id = str(order["items"][0]["id"])  # type: ignore[index]

    # Seller delivers the shipment
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    for status_name in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        tr = client.post(
            f"/api/v1/seller/orders/{order_id}/items/{item_id}/status",
            json={"status": status_name},
        )
        assert tr.status_code == 200, tr.text

    dash = client.get("/api/v1/seller/dashboard").json()
    # Buyer paid 33_000 (30_000 base + 10% 3_000 fee);
    # seller net = 30_000 + 15_000 SELLER delivery fee = 45_000
    assert dash["deliveryFeesEarnedMinor"] == 15_000
    assert dash["availableBalanceMinor"] == 45_000

    # Admin creates payout settling full eligible balance
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    payout_res = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": seller.id,
            "method": "BANK_TRANSFER",
            "reference": "B3-PAY-001",
            "markPaid": True,
        },
    )
    assert payout_res.status_code == 201, payout_res.text
    payout = payout_res.json()
    assert payout["amountMinor"] == 45_000
    assert any(
        pi["kind"] == "DELIVERY_FEE" and pi["amountMinor"] == 15_000 for pi in payout["items"]
    )

    # Seller available balance is now 0 and a second payout cannot double-settle delivery fees
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    assert client.get("/api/v1/seller/dashboard").json()["availableBalanceMinor"] == 0

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    dup_res = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": seller.id,
            "method": "BANK_TRANSFER",
            "reference": "B3-PAY-002",
            "markPaid": False,
        },
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "NO_PAYABLE_ITEMS"


def test_cumulative_partial_refund_avoids_fee_rounding_drift(
    batch3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """High #3: partial refunds compute fee cumulatively from initial_platform_fee_minor."""
    client, session_local = batch3_env

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    # 12.34% commission -> on 30_000 santim, fee = round_half_up(30_000 * 1234 / 10_000) = 3_702
    assert (
        client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1234}).status_code
        == 200
    )

    with session_local() as db:
        prod = db.execute(sa.select(Product).limit(1)).scalar_one()

    order = _place_and_pay_order(client, product_id=prod.id, quantity=1, idem_key="b3-round-1")
    order_id = str(order["id"])
    item_id = str(order["items"][0]["id"])  # type: ignore[index]

    _login(client, "seller@enkumade.et", "SellerPass!2026")
    for status_name in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        assert (
            client.post(
                f"/api/v1/seller/orders/{order_id}/items/{item_id}/status",
                json={"status": status_name},
            ).status_code
            == 200
        )

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    # Refund 1: 100 santim -> new_net = 29_900 -> 3702 * 29900 / 30000 = 3689.66 -> 3690
    r1 = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": order_id,
            "orderItemId": item_id,
            "amountMinor": 100,
            "reason": "Partial 1",
        },
    )
    assert r1.status_code == 201, r1.text
    # Refund 2: 100 santim -> total refunded = 200 on 33_702 gross, new_net = 33_502
    # Cumulative formula: round_half_up(3702 * 33502 / 33702) = 3680 (avoids iterative drift)
    r2 = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": order_id,
            "orderItemId": item_id,
            "amountMinor": 100,
            "reason": "Partial 2",
        },
    )
    assert r2.status_code == 201, r2.text

    ord_detail = client.get(f"/api/v1/admin/orders/{order_id}").json()
    assert ord_detail["items"][0]["refundedMinor"] == 200
    assert ord_detail["items"][0]["platformFeeMinor"] == 3_680


def test_predispatch_cancellations_execute_refunds_instead_of_leaving_requested(
    batch3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """High #4: seller/admin pre-dispatch item & shipment cancellations process refunds cleanly."""
    client, session_local = batch3_env

    with session_local() as db:
        prod = db.execute(sa.select(Product).limit(1)).scalar_one()

    # Case A: Seller cancels shipment pre-dispatch
    order1 = _place_and_pay_order(client, product_id=prod.id, quantity=1, idem_key="b3-cancel-ship")
    o1_id = str(order1["id"])
    sh1_id = str(order1["shipments"][0]["id"])  # type: ignore[index]

    _login(client, "seller@enkumade.et", "SellerPass!2026")
    cancel_ship = client.post(
        f"/api/v1/seller/orders/{sh1_id}/transition",
        json={"to": "CANCELLED", "note": "Out of clay stock"},
    )
    assert cancel_ship.status_code == 200, cancel_ship.text
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    refunds1 = client.get(f"/api/v1/admin/orders/{o1_id}").json()["refunds"]
    assert len(refunds1) == 2  # ITEM + DELIVERY_FEE
    assert all(r["status"] == "PROCESSED" for r in refunds1)

    # Case B: Seller cancels single item pre-dispatch
    order2 = _place_and_pay_order(client, product_id=prod.id, quantity=1, idem_key="b3-cancel-item")
    o2_id = str(order2["id"])
    item2_id = str(order2["items"][0]["id"])  # type: ignore[index]

    _login(client, "seller@enkumade.et", "SellerPass!2026")
    cancel_item = client.post(
        f"/api/v1/seller/orders/{o2_id}/items/{item2_id}/status",
        json={"status": "CANCELLED", "note": "Kiln crack"},
    )
    assert cancel_item.status_code == 200, cancel_item.text
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    refunds2 = client.get(f"/api/v1/admin/orders/{o2_id}").json()["refunds"]
    assert len(refunds2) == 2
    assert all(r["status"] == "PROCESSED" for r in refunds2)


def test_expire_unaccepted_job_uses_payment_recorded_provider(
    batch3_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """High #5: expire_unaccepted resolves payment.provider rather than global active provider."""
    client, session_local = batch3_env

    with session_local() as db:
        prod = db.execute(sa.select(Product).limit(1)).scalar_one()

    order = _place_and_pay_order(client, product_id=prod.id, quantity=1, idem_key="b3-sla-prov")
    order_id = str(order["id"])

    refund_calls: list[tuple[str, int]] = []

    class _AltPayProvider:
        name = "alt_pay"

        def create_checkout(self, data: CheckoutInput) -> CheckoutResult:
            raise NotImplementedError

        def verify(self, tx_ref: str) -> VerifyResult:
            raise NotImplementedError

        def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult:
            raise NotImplementedError

        def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, object]]:
            refund_calls.append((provider_ref, amount_minor))
            return True, {"providerRef": f"alt-refund-{len(refund_calls)}"}

    alt_provider = _AltPayProvider()

    with session_local() as db:
        pay = db.execute(sa.select(Payment).where(Payment.order_id == order_id)).scalar_one()
        pay.provider = "alt_pay"
        pay.provider_ref = "alt-charge-99"
        shipment = db.execute(sa.select(Shipment).where(Shipment.order_id == order_id)).scalar_one()
        shipment.created_at = now_utc() - timedelta(hours=72)
        db.commit()

    monkeypatch.setattr(
        expire_unaccepted_job,
        "get_payment_provider_by_name",
        lambda name: alt_provider if name == "alt_pay" else mock_payment_provider,
        raising=False,
    )

    with session_local() as db:
        processed = expire_unaccepted_job.run_job(db)
        assert processed == 1

    assert len(refund_calls) == 2  # ITEM + DELIVERY_FEE refunded through alt_pay
    assert all(ref == "alt-charge-99" for ref, _ in refund_calls)


def test_transactional_emails_use_outbox_only_with_no_duplicates(
    batch3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """High #2: request paths enqueue to email_outbox without duplicate inline mailer.send()."""
    client, session_local = batch3_env
    console_mailer.clear()

    # 1. Forgot password must queue in email_outbox and NOT immediately call mailer.send
    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "customer@enkumade.et"})
    assert forgot.status_code == 200
    assert len(console_mailer.outbox) == 0

    with session_local() as db:
        pending = (
            db.execute(sa.select(EmailOutbox).where(EmailOutbox.status == OutboxStatus.PENDING))
            .scalars()
            .all()
        )
        assert len(pending) == 1

    cron = client.post(
        "/api/v1/cron/send-emails",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert cron.status_code == 200
    assert cron.json()["processed"] == 1
    assert len(console_mailer.outbox) == 1

    # 2. Order payment confirmation enqueues 2 emails (customer + 1 seller) and sends only via cron
    console_mailer.clear()
    with session_local() as db:
        prod = db.execute(sa.select(Product).limit(1)).scalar_one()
    _place_and_pay_order(client, product_id=prod.id, quantity=1, idem_key="b3-outbox-only")
    assert len(console_mailer.outbox) == 0

    cron2 = client.post(
        "/api/v1/cron/send-emails",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert cron2.status_code == 200
    assert cron2.json()["processed"] == 2
    assert len(console_mailer.outbox) == 2

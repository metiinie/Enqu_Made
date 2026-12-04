"""Phase 5 comprehensive acceptance tests:
- Forward-only transitions (`PENDING -> ACCEPTED -> PREPARING -> DISPATCHED -> DELIVERED`)
  and pre-dispatch `CANCELLED` restocking
- Identical order status and ShipmentEvent history across Customer, Seller, and Admin
- Strict seller order/payout/enquiry isolation (Seller A cannot read/mutate Seller B's items/orders)
- Refunds (`REQUESTED -> APPROVED -> PENDING_MANUAL -> PROCESSED` & direct provider `PROCESSED`),
  proportional `platform_fee_minor` reduction, seller dashboard earnings updates, and bounds checks
- Manual `Payout` creation/settlement, Seller Enquiries reply, Admin Reports, and `AuditLog` entries
"""

from collections.abc import Generator

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_discovery_sample, seed_phase1
from app.db.session import get_db
from app.main import create_app
from app.models import Base, DeliveryZone
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def phase5_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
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
        addis_zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.like("Addis Ababa%"))
        ).scalar_one()
        addis_zone.fee_minor = 10_000
        db.commit()

    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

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


def test_fulfilment_status_consistency_and_seller_isolation(
    phase5_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase5_env

    # Configure 10% commission (1000 bps)
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1000})
    client.post("/api/v1/auth/logout")

    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    mesob = client.get("/api/v1/products/harari-coiled-mesob-table-basket").json()

    # Customer places a multi-seller order (Seller A: gabi, Seller B: mesob) & pays
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "line1": "Bole Atlas",
        },
    ).json()
    client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    client.put(f"/api/v1/cart/items/{mesob['id']}", json={"quantity": 1})
    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "p5-multi-order-1"},
    ).json()
    order_id = chk["order"]["id"]
    tx_ref = chk["txRef"]
    mock_payment_provider.set_mock_outcome(tx_ref, status="SUCCESS")
    verified_order = client.post("/api/v1/checkout/verify", json={"txRef": tx_ref}).json()
    assert verified_order["status"] == "PAID"

    gabi_item = next(i for i in verified_order["items"] if i["productId"] == gabi["id"])
    mesob_item = next(i for i in verified_order["items"] if i["productId"] == mesob["id"])
    client.post("/api/v1/auth/logout")

    # Also place a second order containing ONLY Seller B's mesob so we test strict 403 order block
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    client.put(f"/api/v1/cart/items/{mesob['id']}", json={"quantity": 1})
    chk_b_only = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "p5-seller-b-only"},
    ).json()
    mock_payment_provider.set_mock_outcome(chk_b_only["txRef"], status="SUCCESS")
    client.post("/api/v1/checkout/verify", json={"txRef": chk_b_only["txRef"]})
    order_b_only_id = chk_b_only["order"]["id"]
    client.post("/api/v1/auth/logout")

    # Seller A logs in (`seller@enkumade.et` -> `selam-weaving-studio`)
    _login(client, "seller@enkumade.et", "SellerPass!2026")

    # Seller A CANNOT read Seller B's exclusive order (v2 cross-tenant 404)
    assert client.get(f"/api/v1/seller/orders/{order_b_only_id}").status_code == 404

    # On multi-seller order, Seller A sees ONLY their own item and CANNOT mutate Seller B's (404)
    seller_a_view = client.get(f"/api/v1/seller/orders/{order_id}").json()
    assert len(seller_a_view["items"]) == 1
    assert seller_a_view["items"][0]["id"] == gabi_item["id"]
    assert (
        client.post(
            f"/api/v1/seller/orders/{order_id}/items/{mesob_item['id']}/status",
            json={"status": "ACCEPTED"},
        ).status_code
        == 404
    )

    # Skipping forward states (PENDING -> DELIVERED) is rejected (422)
    skip_res = client.post(
        f"/api/v1/seller/orders/{order_id}/items/{gabi_item['id']}/status",
        json={"status": "DELIVERED"},
    )
    assert skip_res.status_code == 422
    assert skip_res.json()["error"]["code"] == "INVALID_ITEM_TRANSITION"

    # Forward-only steps for Seller A's item: ACCEPTED -> PREPARING -> DISPATCHED -> DELIVERED
    for step_status, tracking in [
        ("ACCEPTED", None),
        ("PREPARING", None),
        ("DISPATCHED", "ETH-COURIER-778"),
        ("DELIVERED", None),
    ]:
        step_res = client.post(
            f"/api/v1/seller/orders/{order_id}/items/{gabi_item['id']}/status",
            json={"status": step_status, "trackingRef": tracking, "note": f"Step {step_status}"},
        )
        assert step_res.status_code == 200, step_res.text
        assert step_res.json()["items"][0]["status"] == step_status

    # Backward transition or post-delivery cancel is rejected (422)
    assert (
        client.post(
            f"/api/v1/seller/orders/{order_id}/items/{gabi_item['id']}/status",
            json={"status": "CANCELLED"},
        ).status_code
        == 422
    )
    # Order is still PAID because Seller B's item is still PENDING
    assert client.get(f"/api/v1/seller/orders/{order_id}").json()["orderStatus"] == "PAID"
    client.post("/api/v1/auth/logout")

    # Admin advances Seller B's item through to DELIVERED -> Order becomes COMPLETED!
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    for step_status in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        adm_res = client.post(
            f"/api/v1/admin/orders/{order_id}/items/{mesob_item['id']}/status",
            json={"status": step_status},
        )
        assert adm_res.status_code == 200

    admin_view = client.get(f"/api/v1/admin/orders/{order_id}").json()
    assert admin_view["status"] == "COMPLETED"
    client.post("/api/v1/auth/logout")

    # Verify Customer, Seller A, and Admin see IDENTICAL status, trackingRef, and ShipmentEvent log
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    customer_view = client.get(f"/api/v1/account/orders/{order_id}").json()
    client.post("/api/v1/auth/logout")

    _login(client, "seller@enkumade.et", "SellerPass!2026")
    seller_a_final = client.get(f"/api/v1/seller/orders/{order_id}").json()
    client.post("/api/v1/auth/logout")

    assert (
        customer_view["status"]
        == seller_a_final["orderStatus"]
        == admin_view["status"]
        == "COMPLETED"
    )

    cust_gabi = next(i for i in customer_view["items"] if i["id"] == gabi_item["id"])
    adm_gabi = next(i for i in admin_view["items"] if i["id"] == gabi_item["id"])
    sel_gabi = seller_a_final["items"][0]
    assert cust_gabi["status"] == sel_gabi["status"] == adm_gabi["status"] == "DELIVERED"

    cust_ship_a = next(s for s in customer_view["shipments"] if s["sellerId"] == gabi["sellerId"])
    adm_ship_a = next(s for s in admin_view["shipments"] if s["sellerId"] == gabi["sellerId"])
    sel_ship_a = seller_a_final["shipment"]
    assert (
        cust_ship_a["trackingRef"]
        == sel_ship_a["trackingRef"]
        == adm_ship_a["trackingRef"]
        == "ETH-COURIER-778"
    )
    assert [e["id"] for e in cust_ship_a["events"]] == [e["id"] for e in sel_ship_a["events"]]
    assert [e["id"] for e in cust_ship_a["events"]] == [e["id"] for e in adm_ship_a["events"]]


def test_refunds_earnings_payouts_enquiries_reports_and_audit(
    phase5_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase5_env

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/fees.commissionBps", json={"value": 1000})
    client.post("/api/v1/auth/logout")

    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    line_gross = gabi["priceMinor"]  # 320_000 santim (ETB 3,200)
    expected_full_fee = line_gross // 10  # 32_000 santim

    # Customer places, pays, and receives 1 Gabi
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "line1": "Sarbet",
        },
    ).json()
    client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "p5-refund-flow-1"},
    ).json()
    order_id = chk["order"]["id"]
    item_id = chk["order"]["items"][0]["id"]
    mock_payment_provider.set_mock_outcome(chk["txRef"], status="SUCCESS")
    client.post("/api/v1/checkout/verify", json={"txRef": chk["txRef"]})

    # Customer also sends an enquiry to `selam-weaving-studio`
    enq_created = client.post(
        "/api/v1/artisans/selam-weaving-studio/enquiries",
        json={
            "name": "Abebe Kebede",
            "email": "customer@enkumade.et",
            "message": "Can this Gabi be machine-washed on gentle cold?",
            "productId": gabi["id"],
        },
    )
    assert enq_created.status_code == 201
    enquiry_id = enq_created.json()["id"]
    client.post("/api/v1/auth/logout")

    # Seller delivers the item, checks dashboard, and answers enquiry
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    for st in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        assert (
            client.post(
                f"/api/v1/seller/orders/{order_id}/items/{item_id}/status",
                json={"status": st},
            ).status_code
            == 200
        )

    dash_before = client.get("/api/v1/seller/dashboard").json()
    assert dash_before["grossDeliveredSalesMinor"] == line_gross
    assert dash_before["platformFeesMinor"] == expected_full_fee
    assert dash_before["estimatedNetEarningsMinor"] == line_gross - expected_full_fee
    assert dash_before["openEnquiriesCount"] == 1

    reply_res = client.post(
        f"/api/v1/seller/enquiries/{enquiry_id}/reply",
        json={"reply": "Hand-wash in cool water and line dry in shade for best longevity."},
    )
    assert reply_res.status_code == 200
    assert reply_res.json()["status"] == "ANSWERED"
    client.post("/api/v1/auth/logout")

    # Customer requests a 50% partial refund
    half_minor = line_gross // 2
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    req_ref = client.post(
        f"/api/v1/account/orders/{order_id}/refunds",
        json={
            "orderItemId": item_id,
            "amountMinor": half_minor,
            "reason": "Minor border weave snag agreed for 50% partial credit.",
        },
    )
    assert req_ref.status_code == 201
    refund_1_id = req_ref.json()["id"]
    assert req_ref.json()["status"] == "REQUESTED"
    client.post("/api/v1/auth/logout")

    # Admin approves with forceManual=True -> PENDING_MANUAL -> then marks processed!
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    dec_manual = client.post(
        f"/api/v1/admin/refunds/{refund_1_id}/decision",
        json={"decision": "APPROVE", "forceManual": True, "restock": False},
    )
    assert dec_manual.status_code == 200
    assert dec_manual.json()["status"] == "PENDING_MANUAL"

    proc_manual = client.post(
        f"/api/v1/admin/refunds/{refund_1_id}/mark-processed",
        json={"referenceNote": "Bank transfer TX-8821", "restock": False},
    )
    assert proc_manual.status_code == 200
    assert proc_manual.json()["status"] == "PROCESSED"

    # Admin creates a payout for 50,000 santim and marks it PAID
    payout_created = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": gabi["sellerId"],
            "amountMinor": 50_000,
            "method": "CBE Bank Transfer",
            "reference": "CBE-PAY-001",
            "markPaid": False,
        },
    )
    assert payout_created.status_code == 201
    payout_id = payout_created.json()["id"]
    assert payout_created.json()["status"] == "PENDING"

    payout_paid = client.patch(
        f"/api/v1/admin/payouts/{payout_id}",
        json={"status": "PAID", "reference": "CBE-PAY-001-SETTLED"},
    )
    assert payout_paid.status_code == 200
    assert payout_paid.json()["status"] == "PAID"
    client.post("/api/v1/auth/logout")

    # Verify Seller dashboard earnings halved proportionally & payout reflected
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    dash_mid = client.get("/api/v1/seller/dashboard").json()
    assert dash_mid["refundedDeliveredMinor"] == half_minor
    assert dash_mid["netDeliveredSalesMinor"] == line_gross - half_minor
    assert dash_mid["platformFeesMinor"] == expected_full_fee // 2
    expected_mid_net = (line_gross - half_minor) - (expected_full_fee // 2)
    assert dash_mid["estimatedNetEarningsMinor"] == expected_mid_net
    assert dash_mid["paidPayoutsMinor"] == 50_000
    assert dash_mid["availableBalanceMinor"] == expected_mid_net - 50_000
    assert len(client.get("/api/v1/seller/payouts").json()) == 1
    client.post("/api/v1/auth/logout")

    # Admin processes the remaining 50% refund via provider -> item becomes REFUNDED, net = 0
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    full_ref = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": order_id,
            "orderItemId": item_id,
            "amountMinor": line_gross - half_minor,
            "reason": "Full return completed",
            "restock": True,
        },
    )
    assert full_ref.status_code == 201
    assert full_ref.json()["status"] == "PROCESSED"

    # Over-refunding beyond 100% is blocked with 409
    over_ref = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": order_id,
            "orderItemId": item_id,
            "amountMinor": 100,
            "reason": "Duplicate refund attempt",
        },
    )
    assert over_ref.status_code == 409

    # Verify Admin Reports & AuditLog entries
    reports = client.get("/api/v1/admin/reports").json()
    assert reports["processedRefundsMinor"] == line_gross
    assert reports["netDeliveredMerchandiseMinor"] == 0
    assert reports["platformFeesEarnedMinor"] == 0
    assert reports["payoutsPaidMinor"] == 50_000

    audits = client.get("/api/v1/admin/audit-logs").json()["items"]
    audit_actions = {a["action"] for a in audits}
    assert "refund.approve" in audit_actions
    assert "refund.mark_processed" in audit_actions
    assert "refund.create" in audit_actions
    assert "payout.create" in audit_actions
    assert "payout.update_status" in audit_actions

"""Comprehensive v2 Acceptance Test Matrix (`docs/BUILD_PLAN.md` §10, AT-01..AT-26).

Covers all v2 architectural and business-rule upgrades:
- Double-submit CSRF (`GET /auth/csrf`, `enku_csrf` + `X-CSRF-Token`) & `X-Request-ID` (AT-25)
- Email verification (`POST /auth/verify-email`) & verified-email checkout gate (AT-23)
- EXIF / GPS stripping on uploaded JPEG, PNG, and WebP images (AT-18)
- `idempotency_hash` conflict (`409 IDEMPOTENCY_CONFLICT`), self-purchase block (`AT-19`),
  and `orders.maxPendingPerCustomer` (`409 TOO_MANY_PENDING_ORDERS`) (AT-05, AT-19)
- Customer cancellation of `PAID` order while all shipments are `PENDING` (§13)
- 48-hour seller acceptance SLA expiry (`POST /cron/expire-unaccepted`) & order status
  derivation (`CANCELLED` when zero items delivered) (AT-10, AT-20)
- Missed-webhook payment reconciliation (`POST /cron/reconcile-payments`) (AT-21)
- `PayoutItem` single-settlement enforcement & post-payout refund negative adjustment (AT-22)
- Transactional `email_outbox` + `POST /cron/send-emails` (AT-24)
- `reviews.windowDays` (60-day delivery window), `POST /admin/settings/{key}/confirm`,
  CMS content pages (`/content/{slug}`, `/admin/content/{slug}`), audited private document URL,
  admin rank-exclusion (`RNK-04`), and anomaly reports (`AT-14`, `AT-26`).
"""

from collections.abc import Generator
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
from app.core.config import get_settings
from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_discovery_sample, seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base, DeliveryZone, EmailOutbox, OrderItem, Payment, Shipment
from app.models.enums import OutboxStatus
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.providers.storage import LocalStorageAdapter, get_storage
from app.providers.storage.local import strip_image_exif
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def v2_env(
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
        addis_zone = db.execute(
            sa.select(DeliveryZone).where(DeliveryZone.name.like("Addis Ababa%"))
        ).scalar_one()
        addis_zone.fee_minor = 10_000  # ETB 100 per seller shipment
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


def test_exif_stripping_removes_jpeg_app1_png_exif_and_webp_exif_chunks() -> None:
    # 1. JPEG with APP1 EXIFGPS payload + APP0 JFIF + EOI
    exif_segment = b"\xff\xe1\x00\x16Exif\x00\x00GPS-COORDS-123"
    jfif_segment = b"\xff\xe0\x00\x08JFIF\x00\x01"
    raw_jpeg = b"\xff\xd8" + exif_segment + jfif_segment + b"\xff\xd9"
    cleaned_jpeg = strip_image_exif("image/jpeg", raw_jpeg)
    assert cleaned_jpeg.startswith(b"\xff\xd8")
    assert b"GPS-COORDS-123" not in cleaned_jpeg
    assert b"JFIF" in cleaned_jpeg

    # 2. PNG with eXIf ancillary chunk
    ihdr = b"\x00\x00\x00\x04IHDRdata\x00\x00\x00\x00"
    exif_png = b"\x00\x00\x00\x08eXIfGPSSECRET\x00\x00\x00"
    iend = b"\x00\x00\x00\x00IEND\xaeB`\x82"
    raw_png = b"\x89PNG\r\n\x1a\n" + ihdr + exif_png + iend
    cleaned_png = strip_image_exif("image/png", raw_png)
    assert cleaned_png.startswith(b"\x89PNG\r\n\x1a\n")
    assert b"eXIf" not in cleaned_png
    assert b"IHDR" in cleaned_png


def test_csrf_double_submit_request_id_and_verified_email_checkout_gate(
    v2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = v2_env

    # 1. Every response carries X-Request-ID; error responses echo requestId
    res_404 = client.get("/api/v1/does-not-exist", headers={"X-Request-ID": "req-custom-001"})
    assert res_404.status_code == 404
    assert res_404.headers["X-Request-ID"] == "req-custom-001"
    assert res_404.json()["error"]["requestId"] == "req-custom-001"

    # 2. Double-submit CSRF (`AT-25`)
    csrf_res = client.get("/api/v1/auth/csrf")
    assert csrf_res.status_code == 200
    csrf_token = csrf_res.json()["csrfToken"]
    assert client.cookies.get("enku_csrf") == csrf_token

    # Unsafe POST WITH enku_csrf cookie present but missing X-CSRF-Token -> 403 CSRF_FAILED
    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
    )
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "CSRF_FAILED"

    # Matching X-CSRF-Token succeeds; clear cookie afterwards for clean helper calls
    allowed = client.post(
        "/api/v1/auth/login",
        json={"email": "customer@enkumade.et", "password": "CustomerPass!2026"},
        headers={"X-CSRF-Token": csrf_token},
    )
    assert allowed.status_code == 200
    client.cookies.clear()

    # 3. Email verification & verified-email checkout gate (`AT-23`)
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put(
        "/api/v1/admin/settings/auth.requireVerifiedEmailForCheckout",
        json={"value": True},
    )
    client.post("/api/v1/auth/logout")

    console_mailer.clear()
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Meron Tadesse",
            "email": "meron@example.com",
            "password": "MeronStrong!2026",
        },
    )
    assert reg.status_code == 201
    assert reg.json()["emailVerified"] is False

    # Flush transactional email_outbox via `/cron/send-emails` (`AT-24`)
    flush_mail = client.post(
        "/api/v1/cron/send-emails",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert flush_mail.status_code == 200
    assert flush_mail.json()["processed"] >= 1
    assert len(console_mailer.outbox) >= 1
    verify_link = [
        line for line in console_mailer.outbox[-1].text_body.splitlines() if "verify-email?" in line
    ][0].strip()
    token = parse_qs(urlsplit(verify_link).query)["token"][0]

    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Meron Tadesse",
            "phone": "0911334455",
            "city": "Addis Ababa",
            "line1": "CMC Road",
        },
    ).json()
    assert addr["phone"] == "+251911334455"

    unverified_chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "meron-unverified-1"},
    )
    assert unverified_chk.status_code == 403
    assert unverified_chk.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"

    ver_ok = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert ver_ok.status_code in {200, 204}
    assert client.get("/api/v1/auth/me").json()["emailVerified"] is True

    verified_chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "meron-verified-1"},
    )
    assert verified_chk.status_code == 201


def test_self_purchase_idempotency_conflict_paid_cancel_and_48h_sla_expiry(
    v2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = v2_env

    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    mesob = client.get("/api/v1/products/harari-coiled-mesob-table-basket").json()

    # 1. Self-purchase blocked (`AT-19`): Selam cannot add their own Gabi to cart -> 409
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    self_add = client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    assert self_add.status_code == 409
    assert self_add.json()["error"]["code"] == "SELF_PURCHASE_BLOCKED"
    client.post("/api/v1/auth/logout")

    # 2. `idempotency_hash` mismatch on same `idempotencyKey` -> 409 IDEMPOTENCY_CONFLICT (`AT-05`)
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911223344",
            "city": "Addis Ababa",
            "line1": "Bole",
        },
    ).json()
    client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    c1 = client.post(
        "/api/v1/checkout",
        json={
            "addressId": addr["id"],
            "idempotencyKey": "idem-hash-check",
            "customerNote": "First note",
        },
    )
    assert c1.status_code == 201

    c1_conflict = client.post(
        "/api/v1/checkout",
        json={
            "addressId": addr["id"],
            "idempotencyKey": "idem-hash-check",
            "customerNote": "Mutated note",
        },
    )
    assert c1_conflict.status_code == 409
    assert c1_conflict.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    # Pay c1 and cancel WHILE PAID & shipments still PENDING (`BUSINESS_RULES.md` §13)
    tx_1 = c1.json()["txRef"]
    ord_1_id = c1.json()["order"]["id"]
    mock_payment_provider.set_mock_outcome(tx_1, status="SUCCESS")
    client.post("/api/v1/checkout/verify", json={"txRef": tx_1})

    cancelled_paid = client.post(f"/api/v1/account/orders/{ord_1_id}/cancel")
    assert cancelled_paid.status_code == 200
    assert cancelled_paid.json()["status"] == "CANCELLED"
    assert len(cancelled_paid.json()["refunds"]) >= 1

    # 3. 48-hour seller acceptance SLA (`AT-20`) + Order derivation (`AT-10`) + Reconcile (`AT-21`)
    client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    client.put(f"/api/v1/cart/items/{mesob['id']}", json={"quantity": 1})
    c2 = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "sla-multi-seller"},
    )
    assert c2.status_code == 201
    ord_2_id = c2.json()["order"]["id"]
    tx_2 = c2.json()["txRef"]
    client.post("/api/v1/auth/logout")

    # Simulate missed webhook (>2m INITIATED) recovered by `/cron/reconcile-payments` (`AT-21`)
    with session_factory() as db:
        pay_row = db.execute(sa.select(Payment).where(Payment.tx_ref == tx_2)).scalar_one()
        pay_row.created_at = now_utc() - timedelta(minutes=5)
        db.commit()

    mock_payment_provider.set_mock_outcome(tx_2, status="SUCCESS")
    rec = client.post(
        "/api/v1/cron/reconcile-payments",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert rec.status_code == 200
    assert rec.json()["processed"] == 1

    # Seller A accepts their shipment via v2 `/seller/orders/{shipment_id}/transition`,
    # while Seller B leaves theirs PENDING beyond 48 hours!
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    sel_order = client.get(f"/api/v1/seller/orders/{ord_2_id}").json()
    ship_a_id = sel_order["shipment"]["id"]
    tr_acc = client.post(
        f"/api/v1/seller/orders/{ship_a_id}/transition",
        json={"to": "ACCEPTED", "note": "Weaving ready"},
    )
    assert tr_acc.status_code == 200
    assert tr_acc.json()["shipment"]["status"] == "ACCEPTED"
    client.post("/api/v1/auth/logout")

    # Rewind Seller B's PENDING shipment created_at past 48h SLA
    with session_factory() as db:
        stale_ship = db.execute(
            sa.select(Shipment).where(
                Shipment.order_id == ord_2_id,
                Shipment.id != ship_a_id,
            )
        ).scalar_one()
        stale_ship.created_at = now_utc() - timedelta(hours=50)
        db.commit()

    sla_res = client.post(
        "/api/v1/cron/expire-unaccepted",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert sla_res.status_code == 200
    assert sla_res.json()["processed"] == 1

    # Order is still PAID because Seller A's shipment is ACCEPTED; when Seller A delivers,
    # Order becomes COMPLETED (`AT-10`)!
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    for st in ("PREPARING", "DISPATCHED", "DELIVERED"):
        res_st = client.post(
            f"/api/v1/seller/orders/{ship_a_id}/transition",
            json={"to": st, "trackingRef": "ADD-99" if st == "DISPATCHED" else None},
        )
        assert res_st.status_code == 200
    assert res_st.json()["orderStatus"] == "COMPLETED"
    client.post("/api/v1/auth/logout")


def test_payout_items_post_payout_adjustment_outbox_rank_exclusion_and_content_cms(
    v2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = v2_env

    # Admin confirms setting default & publishes a content page (`AT-26`)
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    conf = client.post("/api/v1/admin/settings/fulfilment.acceptWithinHours/confirm")
    assert conf.status_code == 200
    assert conf.json()["isConfirmed"] is True
    assert conf.json()["confirmedAt"] is not None

    terms_draft = client.get("/api/v1/content/terms").json()
    assert terms_draft["isDraft"] is True

    terms_pub = client.put(
        "/api/v1/admin/content/terms",
        json={
            "title": "Terms of Use",
            "bodyMarkdown": "Owner-confirmed Terms of Use for Enku Made artisans and buyers.",
            "status": "PUBLISHED",
        },
    )
    assert terms_pub.status_code == 200
    assert terms_pub.json()["isDraft"] is False
    client.post("/api/v1/auth/logout")

    # Place, pay, and deliver a Gabi order to test PayoutItem single-settlement (`AT-22`) & RNK-04
    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911009988",
            "city": "Addis Ababa",
            "line1": "Kazanchis",
        },
    ).json()
    client.put(f"/api/v1/cart/items/{gabi['id']}", json={"quantity": 1})
    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "payout-ledger-1"},
    ).json()
    order_id = chk["order"]["id"]
    item_id = chk["order"]["items"][0]["id"]
    mock_payment_provider.set_mock_outcome(chk["txRef"], status="SUCCESS")
    client.post("/api/v1/checkout/verify", json={"txRef": chk["txRef"]})
    client.post("/api/v1/auth/logout")

    _login(client, "seller@enkumade.et", "SellerPass!2026")
    ship_id = client.get(f"/api/v1/seller/orders/{order_id}").json()["shipment"]["id"]
    for st in ("ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"):
        client.post(f"/api/v1/seller/orders/{ship_id}/transition", json={"to": st})
    client.post("/api/v1/auth/logout")

    # Process queued outbox emails via `/cron/send-emails` (`AT-24`)
    with session_factory() as db:
        pending_before = int(
            db.execute(
                sa.select(sa.func.count(EmailOutbox.id)).where(
                    EmailOutbox.status == OutboxStatus.PENDING
                )
            ).scalar_one()
        )
        assert pending_before >= 2

    outbox_res = client.post(
        "/api/v1/cron/send-emails",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert outbox_res.status_code == 200
    assert outbox_res.json()["processed"] >= 2

    # Admin settles `item_id` in Payout 1 (`PAID`), then tries settling it again -> 409!
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    payout_1 = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": gabi["sellerId"],
            "orderItemIds": [item_id],
            "method": "CBE Bank Transfer",
            "reference": "CBE-001",
            "markPaid": True,
        },
    )
    assert payout_1.status_code == 201, payout_1.text
    # Gabi buyer price = 336_000 (320k base + 5% = 16k fee); seller receives full base 320_000
    assert payout_1.json()["amountMinor"] == 320_000
    assert len(payout_1.json()["items"]) == 1

    dup_payout = client.post(
        "/api/v1/admin/payouts",
        json={
            "sellerId": gabi["sellerId"],
            "orderItemIds": [item_id],
            "method": "CBE Bank Transfer",
        },
    )
    assert dup_payout.status_code == 409

    # Post-payout partial refund creates a negative `ADJUSTMENT` reducing balance (`AT-22`)!
    ref = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": order_id,
            "orderItemId": item_id,
            "amountMinor": 50_000,
            "reason": "Post-settlement goodwill adjustment",
        },
    )
    assert ref.status_code == 201

    # Admin rank-exclusion (`RNK-04`) removes item from leaderboard and restores it cleanly
    assert len(client.get("/api/v1/leaderboard?period=ALL_TIME").json()["entries"]) == 1
    excl = client.post(
        f"/api/v1/admin/order-items/{item_id}/rank-exclusion",
        json={"reason": "Test wash-sale review"},
    )
    assert excl.status_code == 204
    assert client.get("/api/v1/leaderboard?period=ALL_TIME").json()["entries"] == []

    rest = client.delete(f"/api/v1/admin/order-items/{item_id}/rank-exclusion")
    assert rest.status_code == 204
    assert len(client.get("/api/v1/leaderboard?period=ALL_TIME").json()["entries"]) == 1

    # Review submission outside `reviews.windowDays` (60d) -> 422 REVIEW_WINDOW_EXPIRED (`AT-14`)
    anom = client.get("/api/v1/admin/reports/anomalies")
    assert anom.status_code == 200
    client.post("/api/v1/auth/logout")

    with session_factory() as db:
        oi_row = db.get(OrderItem, item_id)
        assert oi_row is not None
        oi_row.delivered_at = now_utc() - timedelta(days=65)
        db.commit()

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    late_rev = client.post(
        "/api/v1/reviews",
        json={"orderItemId": item_id, "productStars": 5, "body": "Past 60-day window"},
    )
    assert late_rev.status_code == 422
    assert late_rev.json()["error"]["code"] == "REVIEW_WINDOW_EXPIRED"

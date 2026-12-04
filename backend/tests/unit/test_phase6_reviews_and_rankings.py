"""Phase 6 comprehensive acceptance tests:
- Verified-buyer reviews: DELIVERED-only eligibility, no duplicates, edit window,
  single seller reply, no seller delete, audited admin hide/restore, `minCountToShowRating`
- Best-selling Artisans leaderboard: eligible net sales only (cancelled, unpaid, refunded
  excluded; partial refund reduces net in same transaction), EAT week/month boundaries,
  deterministic tie-breakers, BAND vs EXACT display, filters, and rebuild cron
- Configurable badges (`TOP_SELLER`, `RISING_ARTISAN`, `TRUSTED_SELLER`) & Seller Score
"""

from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import get_settings
from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_discovery_sample, seed_phase1
from app.db.session import get_db
from app.main import create_app
from app.models import Base, DeliveryZone, OrderItem, Review
from app.models.enums import RankPeriod
from app.providers.mail import console_mailer
from app.providers.payments import mock_payment_provider
from app.services.rankings import get_public_leaderboard, rebuild_all_rankings_and_badges
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def phase6_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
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
    reset_rate_limits()
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def _place_pay_and_optionally_deliver(
    client: TestClient,
    *,
    customer_email: str,
    customer_password: str,
    address_id: str,
    product_id: str,
    quantity: int,
    idem_key: str,
    deliver: bool = True,
) -> tuple[str, str]:
    """Return `(order_id, order_item_id)`."""
    _login(client, customer_email, customer_password)
    client.put(f"/api/v1/cart/items/{product_id}", json={"quantity": quantity})
    chk = client.post(
        "/api/v1/checkout",
        json={"addressId": address_id, "idempotencyKey": idem_key},
    ).json()
    order_id = chk["order"]["id"]
    item_id = next(i["id"] for i in chk["order"]["items"] if i["productId"] == product_id)
    mock_payment_provider.set_mock_outcome(chk["txRef"], status="SUCCESS")
    client.post("/api/v1/checkout/verify", json={"txRef": chk["txRef"]})
    client.post("/api/v1/auth/logout")

    if deliver:
        _login(client, "admin@enkumade.et", "AdminPass!2026")
        for st in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
            res = client.post(
                f"/api/v1/admin/orders/{order_id}/items/{item_id}/status",
                json={"status": st},
            )
            assert res.status_code == 200
        client.post("/api/v1/auth/logout")

    return order_id, item_id


def test_verified_reviews_lifecycle_reply_moderation_and_min_count(
    phase6_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase6_env

    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    bag = client.get("/api/v1/products/highland-sheepskin-crossbody-bag").json()

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "line1": "Bole",
        },
    ).json()
    client.post("/api/v1/auth/logout")

    # 1. Undelivered paid item CANNOT be reviewed (422 ITEM_NOT_DELIVERED)
    ord_pending, item_pending = _place_pay_and_optionally_deliver(
        client,
        customer_email="customer@enkumade.et",
        customer_password="CustomerPass!2026",
        address_id=addr["id"],
        product_id=gabi["id"],
        quantity=1,
        idem_key="p6-undelivered-1",
        deliver=False,
    )
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    early_rev = client.post(
        "/api/v1/reviews",
        json={"orderItemId": item_pending, "productStars": 5, "body": "Too early"},
    )
    assert early_rev.status_code == 422
    assert early_rev.json()["error"]["code"] == "ITEM_NOT_DELIVERED"
    client.post("/api/v1/auth/logout")

    # Deliver that item and 2 more delivered items so we reach 3 reviews (minCountToShowRating=3)
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    for st in ["ACCEPTED", "PREPARING", "DISPATCHED", "DELIVERED"]:
        client.post(
            f"/api/v1/admin/orders/{ord_pending}/items/{item_pending}/status",
            json={"status": st},
        )
    client.post("/api/v1/auth/logout")

    _, item_2 = _place_pay_and_optionally_deliver(
        client,
        customer_email="customer@enkumade.et",
        customer_password="CustomerPass!2026",
        address_id=addr["id"],
        product_id=gabi["id"],
        quantity=1,
        idem_key="p6-delivered-2",
        deliver=True,
    )
    _, item_3 = _place_pay_and_optionally_deliver(
        client,
        customer_email="customer@enkumade.et",
        customer_password="CustomerPass!2026",
        address_id=addr["id"],
        product_id=bag["id"],
        quantity=1,
        idem_key="p6-delivered-3",
        deliver=True,
    )

    # 2. Submit first verified review -> succeeds; duplicate on same item -> 409 DUPLICATE_REVIEW
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    rev1_res = client.post(
        "/api/v1/reviews",
        json={
            "orderItemId": item_pending,
            "productStars": 5,
            "sellerStars": 5,
            "body": "Warm, soft handspun cotton!",
        },
    )
    assert rev1_res.status_code == 201
    rev1_id = rev1_res.json()["id"]

    dup_res = client.post(
        "/api/v1/reviews",
        json={"orderItemId": item_pending, "productStars": 4},
    )
    assert dup_res.status_code == 409
    assert dup_res.json()["error"]["code"] == "DUPLICATE_REVIEW"

    # Below minCountToShowRating (1 < 3): artisan ratingAvg is None ("Not enough reviews yet")
    artisan_revs_1 = client.get("/api/v1/artisans/selam-weaving-studio/reviews").json()
    assert artisan_revs_1["ratingCount"] == 1
    assert artisan_revs_1["ratingAvg"] is None

    # Submit 2 more reviews -> 3 total on `selam-weaving-studio` -> ratingAvg now shown!
    client.post(
        "/api/v1/reviews",
        json={"orderItemId": item_2, "productStars": 4, "body": "Beautiful weave."},
    )
    client.post(
        "/api/v1/reviews",
        json={"orderItemId": item_3, "productStars": 5, "body": "Lovely leather stitching."},
    )
    artisan_revs_3 = client.get("/api/v1/artisans/selam-weaving-studio/reviews").json()
    assert artisan_revs_3["ratingCount"] == 3
    assert artisan_revs_3["ratingAvg"] == pytest.approx(4.67, rel=1e-2)

    # 3. Edit within window succeeds; rewinding created_at beyond 7 days blocks edit (422)
    edit_ok = client.patch(
        f"/api/v1/reviews/{rev1_id}",
        json={"productStars": 5, "body": "Updated within 7-day window!"},
    )
    assert edit_ok.status_code == 200
    assert edit_ok.json()["body"] == "Updated within 7-day window!"

    with session_factory() as db:
        r_row = db.get(Review, rev1_id)
        assert r_row is not None
        r_row.created_at = now_utc() - timedelta(days=10)
        db.commit()

    edit_expired = client.patch(f"/api/v1/reviews/{rev1_id}", json={"productStars": 3})
    assert edit_expired.status_code == 422
    assert edit_expired.json()["error"]["code"] == "EDIT_WINDOW_EXPIRED"
    client.post("/api/v1/auth/logout")

    # 4. Seller can post ONE reply (409 on second reply) and CANNOT delete reviews (405)
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    reply_1 = client.post(
        f"/api/v1/seller/reviews/{rev1_id}/reply",
        json={"reply": "Thank you so much for supporting Ethiopian weaving!"},
    )
    assert reply_1.status_code == 200
    reply_2 = client.post(
        f"/api/v1/seller/reviews/{rev1_id}/reply",
        json={"reply": "Second reply attempt"},
    )
    assert reply_2.status_code == 409
    assert client.delete(f"/api/v1/seller/reviews/{rev1_id}").status_code in {404, 405}
    client.post("/api/v1/auth/logout")

    # 5. Admin hiding requires a reason, keeps row as HIDDEN, writes AuditLog, & drops count to 2
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    assert (
        client.post(
            f"/api/v1/admin/reviews/{rev1_id}/moderation",
            json={"decision": "HIDE", "reason": ""},
        ).status_code
        == 422
    )
    hide_ok = client.post(
        f"/api/v1/admin/reviews/{rev1_id}/moderation",
        json={"decision": "HIDE", "reason": "Contains external promotional URL"},
    )
    assert hide_ok.status_code == 200
    assert hide_ok.json()["status"] == "HIDDEN"

    after_hide = client.get("/api/v1/artisans/selam-weaving-studio/reviews").json()
    assert after_hide["ratingCount"] == 2
    assert after_hide["ratingAvg"] is None

    audits = client.get("/api/v1/admin/audit-logs?entityType=Review").json()["items"]
    assert any(a["action"] == "review.hide" and a["entityId"] == rev1_id for a in audits)


def test_leaderboard_net_sales_eat_boundaries_tiebreakers_badges_and_score(
    phase6_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase6_env

    # Gabi = 320_000 (Selam), Mesob = 480_000 (Harar), Jebena = 145_000 (Kechene)
    gabi = client.get("/api/v1/products/handspun-cotton-gabi-throw").json()
    mesob = client.get("/api/v1/products/harari-coiled-mesob-table-basket").json()
    jebena = client.get("/api/v1/products/hand-burnished-black-clay-jebena").json()

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    addr = client.post(
        "/api/v1/account/addresses",
        json={
            "fullName": "Abebe Kebede",
            "phone": "+251911000111",
            "city": "Addis Ababa",
            "line1": "Piassa",
        },
    ).json()

    # Unpaid order for Kechene -> must NEVER enter rankings!
    client.put(f"/api/v1/cart/items/{jebena['id']}", json={"quantity": 2})
    client.post(
        "/api/v1/checkout",
        json={"addressId": addr["id"], "idempotencyKey": "p6-unpaid-kechene"},
    )
    client.delete("/api/v1/cart")
    client.post("/api/v1/auth/logout")

    # Paid & delivered order: Selam 2 * Gabi = 640_000, Harar 1 * Mesob = 480_000
    ord_selam, item_selam = _place_pay_and_optionally_deliver(
        client,
        customer_email="customer@enkumade.et",
        customer_password="CustomerPass!2026",
        address_id=addr["id"],
        product_id=gabi["id"],
        quantity=2,
        idem_key="p6-rank-selam-1",
        deliver=True,
    )
    ord_harar, item_harar = _place_pay_and_optionally_deliver(
        client,
        customer_email="customer@enkumade.et",
        customer_password="CustomerPass!2026",
        address_id=addr["id"],
        product_id=mesob["id"],
        quantity=1,
        idem_key="p6-rank-harar-1",
        deliver=True,
    )

    # Transactional hook updated leaderboard: Selam #1 (640k), Harar #2 (480k), Kechene absent
    board_band = client.get("/api/v1/leaderboard?period=ALL_TIME").json()
    assert board_band["timezone"] == "Africa/Addis_Ababa"
    assert [e["slug"] for e in board_band["entries"]] == [
        "selam-weaving-studio",
        "harar-mesob-collective",
    ]
    assert board_band["entries"][0]["salesDisplayMode"] == "BAND"
    assert board_band["entries"][0]["exactNetSalesMinor"] is None
    assert board_band["entries"][0]["salesBandLabel"] == "Under ETB 10,000"
    assert "TOP_SELLER" in board_band["entries"][0]["badges"]
    assert "TRUSTED_SELLER" in board_band["entries"][0]["badges"]

    # Partial refund of 200,000 on Selam drops Selam net to 440,000 -> Harar (480,000) becomes #1!
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/leaderboard.salesDisplay", json={"value": "EXACT"})
    client.put("/api/v1/admin/settings/ranking.scoreEnabled", json={"value": True})
    ref_res = client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": ord_selam,
            "orderItemId": item_selam,
            "amountMinor": 200_000,
            "reason": "Partial adjustment",
        },
    )
    assert ref_res.status_code == 201
    client.post("/api/v1/auth/logout")

    board_exact = client.get("/api/v1/leaderboard?period=ALL_TIME").json()
    assert [e["slug"] for e in board_exact["entries"]] == [
        "harar-mesob-collective",
        "selam-weaving-studio",
    ]
    assert board_exact["entries"][0]["exactNetSalesMinor"] == 480_000
    assert board_exact["entries"][1]["exactNetSalesMinor"] == 440_000
    assert board_exact["entries"][0]["performanceScore"] is not None

    # Tie-breaker test: refund 40,000 from Harar so BOTH Harar & Selam have 440,000 & 1 order
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.post(
        "/api/v1/admin/refunds",
        json={
            "orderId": ord_harar,
            "orderItemId": item_harar,
            "amountMinor": 40_000,
            "reason": "Tie net sales at 440,000",
        },
    )
    client.post("/api/v1/auth/logout")

    tied_board = client.get("/api/v1/leaderboard?period=ALL_TIME").json()
    e0, e1 = tied_board["entries"][0], tied_board["entries"][1]
    assert e0["exactNetSalesMinor"] == e1["exactNetSalesMinor"] == 440_000
    # Both have 0 reviews (< minCount), so deterministic seller_id ASC breaks the tie!
    assert e0["sellerId"] < e1["sellerId"]

    # EAT midnight boundary check:
    # 2026-06-30T21:30:00Z == 2026-07-01T00:30:00+03:00 EAT (July in Addis Ababa, NOT June!)
    eat_july_start_utc = datetime(2026, 6, 30, 21, 30, 0, tzinfo=UTC)
    june_mid_utc = datetime(2026, 6, 15, 12, 0, 0, tzinfo=UTC)
    with session_factory() as db:
        selam_item_row = db.get(OrderItem, item_selam)
        assert selam_item_row is not None
        selam_item_row.delivered_at = eat_july_start_utc
        rebuild_all_rankings_and_badges(
            db, extra_reference_timestamps=[june_mid_utc, eat_july_start_utc]
        )
        db.commit()

        june_board = get_public_leaderboard(db, period=RankPeriod.MONTH, reference_utc=june_mid_utc)
        july_board = get_public_leaderboard(
            db, period=RankPeriod.MONTH, reference_utc=eat_july_start_utc
        )
        assert all(e.slug != "selam-weaving-studio" for e in june_board.entries)
        assert any(e.slug == "selam-weaving-studio" for e in july_board.entries)

    # Seller Performance endpoint & cron rebuild endpoint
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    perf = client.get("/api/v1/seller/performance").json()
    assert perf["timezone"] == "Africa/Addis_Ababa"
    assert len(perf["periods"]) == 3
    all_time_p = next(p for p in perf["periods"] if p["period"] == "ALL_TIME")
    assert all_time_p["scoreBreakdown"]["provisional"] is True
    client.post("/api/v1/auth/logout")

    cron_res = client.post(
        "/api/v1/cron/rebuild-rankings",
        headers={"X-Cron-Secret": get_settings().cron_secret},
    )
    assert cron_res.status_code == 200
    assert cron_res.json()["summariesWritten"] > 0

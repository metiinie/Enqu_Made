"""Fail-before / pass-after regression tests for Batch 6 performance and scale fixes."""

from collections.abc import Generator
from datetime import timedelta

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core import cache as cache_mod
from app.core.dates import now_utc
from app.core.rate_limit import reset_rate_limits
from app.core.security import hash_password
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import (
    Base,
    Category,
    Order,
    OrderItem,
    Product,
    Refund,
    SellerProfile,
    Setting,
    Shipment,
    User,
)
from app.models.enums import (
    ItemStatus,
    OrderStatus,
    PaymentStatus,
    ProductStatus,
    RankPeriod,
    RefundKind,
    RefundReason,
    RefundStatus,
    Role,
    SellerStatus,
    ShipmentStatus,
    UserStatus,
)
from app.services import rankings as rankings_service
from app.services import settings as settings_service
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def batch6_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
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
        db.commit()

    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_local)

    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as client:
        yield client, session_local

    engine.dispose()


def _create_seller_with_product(
    db: Session,
    *,
    category: Category,
    email: str,
    shop_name: str,
    slug: str,
) -> tuple[User, SellerProfile, Product]:
    user = User(
        name=shop_name,
        email=email,
        password_hash=hash_password("StrongPass123"),
        role=Role.SELLER,
        status=UserStatus.ACTIVE,
        email_verified_at=now_utc(),
    )
    db.add(user)
    db.flush()
    seller = SellerProfile(
        user_id=user.id,
        shop_name=shop_name,
        slug=slug,
        bio="Artisan craft workshop",
        city="Addis Ababa",
        status=SellerStatus.APPROVED,
        approved_at=now_utc(),
        verified_at=now_utc(),
        categories=[category],
    )
    db.add(seller)
    db.flush()
    product = Product(
        seller_id=seller.id,
        category_id=category.id,
        title=f"{shop_name} Piece",
        slug=f"{slug}-piece",
        description="Handcrafted Ethiopian craft piece.",
        price_minor=100_000,
        stock=20,
        status=ProductStatus.PUBLISHED,
    )
    db.add(product)
    db.flush()
    return user, seller, product


def test_rankings_fulfilment_counts_sla_expired_and_excludes_refunded(
    batch6_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    _, session_local = batch6_env
    now = now_utc()

    with session_local() as db:
        category = db.execute(sa.select(Category)).scalars().first()
        assert category is not None

        buyer = User(
            name="Buyer Rank",
            email="buyerrank@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now,
        )
        db.add(buyer)
        db.flush()

        _, seller_a, prod_a = _create_seller_with_product(
            db,
            category=category,
            email="sellera@example.com",
            shop_name="Seller Alpha",
            slug="seller-alpha",
        )
        _, seller_b, prod_b = _create_seller_with_product(
            db,
            category=category,
            email="sellerb@example.com",
            shop_name="Seller Beta",
            slug="seller-beta",
        )

        # Seller A: 1 DELIVERED + 1 unaccepted SLA_EXPIRED + 1 customer pre-acceptance CANCELLED
        seller_a_cases = [
            (
                ShipmentStatus.DELIVERED,
                ItemStatus.DELIVERED,
                now,
                now,
                None,
                None,
            ),
            (
                ShipmentStatus.CANCELLED,
                ItemStatus.CANCELLED,
                None,
                None,
                RefundReason.SLA_EXPIRED,
                None,
            ),
            (
                ShipmentStatus.CANCELLED,
                ItemStatus.CANCELLED,
                None,
                None,
                RefundReason.CANCELLED_BEFORE_DISPATCH,
                "Cancelled by customer before seller acceptance.",
            ),
        ]
        for idx, (
            ship_status,
            item_status,
            acc_at,
            del_at,
            reason_code,
            cancel_reason,
        ) in enumerate(seller_a_cases):
            o = Order(
                order_number=f"ENK-A-{idx}",
                customer_id=buyer.id,
                status=OrderStatus.COMPLETED if del_at else OrderStatus.CANCELLED,
                payment_status=PaymentStatus.SUCCESS,
                subtotal_minor=100_000,
                delivery_fee_minor=0,
                total_minor=100_000,
                shipping_address={"fullName": "Buyer", "city": "Addis Ababa"},
                cancel_reason=cancel_reason,
            )
            db.add(o)
            db.flush()
            sh = Shipment(
                order_id=o.id,
                seller_id=seller_a.id,
                method="ADMIN",
                fee_minor=0,
                status=ship_status,
                accepted_at=acc_at,
                delivered_at=del_at,
                cancelled_at=now if ship_status == ShipmentStatus.CANCELLED else None,
            )
            db.add(sh)
            db.flush()
            oi = OrderItem(
                order_id=o.id,
                shipment_id=sh.id,
                product_id=prod_a.id,
                seller_id=seller_a.id,
                title_snapshot=prod_a.title,
                unit_price_minor=100_000,
                quantity=1,
                status=item_status,
                delivered_at=del_at,
            )
            db.add(oi)
            db.flush()
            if reason_code is not None:
                db.add(
                    Refund(
                        order_id=o.id,
                        order_item_id=oi.id,
                        kind=RefundKind.ITEM,
                        amount_minor=100_000,
                        reason_code=reason_code,
                        reason="Cancelled",
                        status=RefundStatus.PROCESSED,
                    )
                )

        # Seller B: 1 DELIVERED + 1 REFUNDED (delivered earlier, then 100% refunded)
        for idx, (item_status, refunded_minor) in enumerate(
            [
                (ItemStatus.DELIVERED, 0),
                (ItemStatus.REFUNDED, 100_000),
            ]
        ):
            o = Order(
                order_number=f"ENK-B-{idx}",
                customer_id=buyer.id,
                status=OrderStatus.COMPLETED,
                payment_status=PaymentStatus.SUCCESS,
                subtotal_minor=100_000,
                delivery_fee_minor=0,
                total_minor=100_000,
                shipping_address={"fullName": "Buyer", "city": "Addis Ababa"},
            )
            db.add(o)
            db.flush()
            sh = Shipment(
                order_id=o.id,
                seller_id=seller_b.id,
                method="ADMIN",
                fee_minor=0,
                status=ShipmentStatus.DELIVERED,
                accepted_at=now,
                delivered_at=now,
            )
            db.add(sh)
            db.flush()
            db.add(
                OrderItem(
                    order_id=o.id,
                    shipment_id=sh.id,
                    product_id=prod_b.id,
                    seller_id=seller_b.id,
                    title_snapshot=prod_b.title,
                    unit_price_minor=100_000,
                    quantity=1,
                    status=item_status,
                    refunded_minor=refunded_minor,
                    delivered_at=now,
                )
            )
        db.commit()
        seller_a_id = seller_a.id
        seller_b_id = seller_b.id

    with session_local() as db:
        rankings_service.rebuild_all_rankings_and_badges(db)
        db.commit()

        from app.models.trust import SalesSummary

        sum_a = db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id == seller_a_id,
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.scope == "all",
            )
        ).scalar_one()
        assert sum_a.accepted_orders == 2
        assert sum_a.fulfilled_orders == 1
        assert sum_a.score_breakdown is not None
        assert sum_a.score_breakdown["fulfilmentRate"] == 50.0

        sum_b = db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id == seller_b_id,
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.scope == "all",
            )
        ).scalar_one()
        assert sum_b.accepted_orders == 2
        assert sum_b.fulfilled_orders == 1
        assert sum_b.score_breakdown is not None
        assert sum_b.score_breakdown["fulfilmentRate"] == 50.0


def test_scoped_seller_recompute_does_not_rebuild_all_sellers_or_take_global_lock(
    batch6_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    _, session_local = batch6_env
    now = now_utc()

    with session_local() as db:
        category = db.execute(sa.select(Category)).scalars().first()
        assert category is not None
        buyer = User(
            name="Buyer Scope",
            email="buyerscope@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
            email_verified_at=now,
        )
        db.add(buyer)
        db.flush()

        _, seller1, prod1 = _create_seller_with_product(
            db,
            category=category,
            email="scope1@example.com",
            shop_name="Scope Craft 1",
            slug="scope-craft-1",
        )
        _, seller2, prod2 = _create_seller_with_product(
            db,
            category=category,
            email="scope2@example.com",
            shop_name="Scope Craft 2",
            slug="scope-craft-2",
        )

        # Deliver 1 order for seller2 in the past and 1 for seller1 now
        for idx, (s, p, ts) in enumerate(
            [
                (seller2, prod2, now - timedelta(days=20)),
                (seller1, prod1, now),
            ]
        ):
            o = Order(
                order_number=f"ENK-SC-{idx}",
                customer_id=buyer.id,
                status=OrderStatus.COMPLETED,
                payment_status=PaymentStatus.SUCCESS,
                subtotal_minor=100_000,
                delivery_fee_minor=0,
                total_minor=100_000,
                shipping_address={"fullName": "Buyer", "city": "Addis Ababa"},
            )
            db.add(o)
            db.flush()
            sh = Shipment(
                order_id=o.id,
                seller_id=s.id,
                method="ADMIN",
                fee_minor=0,
                status=ShipmentStatus.DELIVERED,
                accepted_at=ts,
                delivered_at=ts,
            )
            db.add(sh)
            db.flush()
            db.add(
                OrderItem(
                    order_id=o.id,
                    shipment_id=sh.id,
                    product_id=p.id,
                    seller_id=s.id,
                    title_snapshot=p.title,
                    unit_price_minor=100_000,
                    quantity=1,
                    status=ItemStatus.DELIVERED,
                    delivered_at=ts,
                )
            )
        db.commit()
        seller1_id = seller1.id
        seller2_id = seller2.id
        prod1_id = prod1.id
        buyer_id = buyer.id

    with session_local() as db:
        rankings_service.rebuild_all_rankings_and_badges(db)
        db.commit()

    from app.models.trust import SalesSummary

    with session_local() as db:
        s2_before = db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id == seller2_id,
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.scope == "all",
            )
        ).scalar_one()
        s2_computed_at_before = s2_before.computed_at

        # Add another delivered order for seller1 so seller1 overtakes seller2
        o2 = Order(
            order_number="ENK-SC-NEW",
            customer_id=buyer_id,
            status=OrderStatus.COMPLETED,
            payment_status=PaymentStatus.SUCCESS,
            subtotal_minor=200_000,
            delivery_fee_minor=0,
            total_minor=200_000,
            shipping_address={"fullName": "Buyer", "city": "Addis Ababa"},
        )
        db.add(o2)
        db.flush()
        sh2 = Shipment(
            order_id=o2.id,
            seller_id=seller1_id,
            method="ADMIN",
            fee_minor=0,
            status=ShipmentStatus.DELIVERED,
            accepted_at=now,
            delivered_at=now,
        )
        db.add(sh2)
        db.flush()
        db.add(
            OrderItem(
                order_id=o2.id,
                shipment_id=sh2.id,
                product_id=prod1_id,
                seller_id=seller1_id,
                title_snapshot="Scope Craft 1 Piece",
                unit_price_minor=100_000,
                quantity=2,
                status=ItemStatus.DELIVERED,
                delivered_at=now,
            )
        )
        db.flush()

        # Recompute scoped to seller1 must NOT wipe/rewrite seller2's computed_at summary
        rankings_service.recompute_on_seller_change(db, seller1_id)
        db.commit()

        s1_after = db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id == seller1_id,
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.scope == "all",
            )
        ).scalar_one()
        s2_after = db.execute(
            sa.select(SalesSummary).where(
                SalesSummary.seller_id == seller2_id,
                SalesSummary.period == RankPeriod.ALL_TIME,
                SalesSummary.scope == "all",
            )
        ).scalar_one()

        assert s1_after.net_sales_minor == 300_000
        assert s1_after.rank == 1
        assert s2_after.rank == 2
        assert s2_after.computed_at == s2_computed_at_before


def test_settings_and_public_cache_ttls_expire_for_multiworker_freshness(
    batch6_env: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, session_local = batch6_env
    fake_clock = [100.0]

    with session_local() as db:
        monkeypatch.setattr(settings_service, "monotonic", lambda: fake_clock[0], raising=False)
        initial = settings_service.get_setting_value(db, "fees.commissionBps")
        assert initial is None

        # Simulate another worker updating the setting directly in PostgreSQL
        row = db.get(Setting, "fees.commissionBps")
        assert row is not None
        row.value = 1250
        db.commit()

        # Advance clock past the multi-worker settings TTL without manual invalidation
        fake_clock[0] += 10.0
        refreshed = settings_service.get_setting_value(db, "fees.commissionBps")
        assert refreshed == 1250

        # Public cache must enforce a bounded max TTL even if caller requests 60s
        monkeypatch.setattr(cache_mod, "is_public_cache_enabled", lambda _db: True)
        monkeypatch.setattr(cache_mod, "monotonic", lambda: fake_clock[0])
        cache_mod.invalidate_public_cache()

        calls = [0]

        def _loader() -> str:
            calls[0] += 1
            return f"v{calls[0]}"

        assert cache_mod.cached_public_read(db, "unit:ttl-cap", _loader, ttl_seconds=60.0) == "v1"
        fake_clock[0] += 5.0
        assert cache_mod.cached_public_read(db, "unit:ttl-cap", _loader, ttl_seconds=60.0) == "v1"
        fake_clock[0] += 11.0
        assert cache_mod.cached_public_read(db, "unit:ttl-cap", _loader, ttl_seconds=60.0) == "v2"


def test_rate_limit_keys_by_email_and_user_across_ips(
    batch6_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_local = batch6_env

    with session_local() as db:
        user = User(
            name="Target Buyer",
            email="target@example.com",
            password_hash=hash_password("StrongPass123"),
            role=Role.CUSTOMER,
            status=UserStatus.ACTIVE,
        )
        db.add(user)
        db.commit()

    # 1. Distributed credential stuffing against one email across 11 rotating IPs must throttle!
    for i in range(10):
        res = client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": f"198.51.100.{i + 1}"},
            json={"email": "target@example.com", "password": "WrongPassword1"},
        )
        assert res.status_code == 401
    blocked_botnet = client.post(
        "/api/v1/auth/login",
        headers={"X-Forwarded-For": "198.51.100.25"},
        json={"email": "target@example.com", "password": "WrongPassword1"},
    )
    assert blocked_botnet.status_code == 429
    assert "Retry-After" in blocked_botnet.headers

    # 2. Shared NAT IP: another user ("other@example.com") behind same IP must not be locked out
    reset_rate_limits()
    for _ in range(10):
        res = client.post(
            "/api/v1/auth/login",
            headers={"X-Forwarded-For": "203.0.113.77"},
            json={"email": "target@example.com", "password": "WrongPassword1"},
        )
        assert res.status_code == 401
    other_user = client.post(
        "/api/v1/auth/login",
        headers={"X-Forwarded-For": "203.0.113.77"},
        json={"email": "other@example.com", "password": "WrongPassword1"},
    )
    assert other_user.status_code == 401

    # 3. Authenticated endpoint (resend-verification, limit=5) must track user across rotating IPs!
    reset_rate_limits()
    login_ok = client.post(
        "/api/v1/auth/login",
        headers={"X-Forwarded-For": "203.0.113.80"},
        json={"email": "target@example.com", "password": "StrongPass123"},
    )
    assert login_ok.status_code == 200
    for i in range(5):
        r = client.post(
            "/api/v1/auth/resend-verification",
            headers={"X-Forwarded-For": f"203.0.113.{100 + i}"},
        )
        assert r.status_code == 200
    r_throttled = client.post(
        "/api/v1/auth/resend-verification",
        headers={"X-Forwarded-For": "203.0.113.199"},
    )
    assert r_throttled.status_code == 429
    assert "Retry-After" in r_throttled.headers

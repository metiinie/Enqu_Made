"""Phase 3 comprehensive tests:
- Discovery sample seed idempotency
- Catalogue keyword search, category/city/price/inStock filters, sorting, pagination
- Product detail delivery transparency + `reviews.minCountToShowRating` threshold
- Artisan directory & shop visibility (PENDING hidden, New Artisans flagged), rate-limited enquiries
- Authenticated wishlist CRUD & user isolation
- Admin homepage curation CRUD, public homepage feed, and AuditLog records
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
from app.models import Base, Product
from app.services.settings import invalidate_settings_cache


@pytest.fixture()
def phase3_env() -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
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
        first = seed_discovery_sample(db)
        second = seed_discovery_sample(db)
        assert first == {"extra_sellers": 3, "sample_products": 6}
        assert second == {"extra_sellers": 0, "sample_products": 0}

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
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> None:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def test_catalogue_search_filters_sorting_pagination_and_product_detail(
    phase3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, session_factory = phase3_env

    # All 6 seeded products visible
    all_prods = client.get("/api/v1/products")
    assert all_prods.status_code == 200
    assert all_prods.json()["total"] == 6

    # Keyword search by title/material/artisan
    jebena_search = client.get("/api/v1/products?q=jebena").json()
    assert jebena_search["total"] == 1
    assert jebena_search["items"][0]["slug"] == "hand-burnished-black-clay-jebena"

    # Category filter
    baskets = client.get("/api/v1/products?category=baskets").json()
    assert baskets["total"] == 1
    assert baskets["items"][0]["sellerCity"] == "Harar"

    # City filter + Locations endpoint
    locations = client.get("/api/v1/catalogue/locations").json()
    assert locations == ["Addis Ababa", "Harar"]
    harar_prods = client.get("/api/v1/products?city=Harar").json()
    assert harar_prods["total"] == 1

    # Price range filter (100_000..300_000 santim -> ETB 1,000..3,000)
    mid_range = client.get(
        "/api/v1/products?minPriceMinor=100000&maxPriceMinor=300000&sort=price_asc"
    ).json()
    prices = [item["priceMinor"] for item in mid_range["items"]]
    assert prices == sorted(prices)
    assert all(100_000 <= p <= 300_000 for p in prices)

    # Set one product stock = 0 and test inStock=true filter
    with session_factory() as db:
        painting = db.execute(
            sa.select(Product).where(Product.slug == "addis-morning-coffee-ceremony-study")
        ).scalar_one()
        painting.stock = 0
        db.commit()

    in_stock_only = client.get("/api/v1/products?inStock=true").json()
    assert in_stock_only["total"] == 5
    assert all(item["stock"] > 0 for item in in_stock_only["items"])

    # Pagination
    page1 = client.get("/api/v1/products?sort=price_desc&limit=2&offset=0").json()
    page2 = client.get("/api/v1/products?sort=price_desc&limit=2&offset=2").json()
    assert len(page1["items"]) == 2
    assert len(page2["items"]) == 2
    assert page1["items"][0]["priceMinor"] >= page1["items"][1]["priceMinor"]
    assert page1["items"][1]["priceMinor"] >= page2["items"][0]["priceMinor"]

    # Product detail includes delivery transparency and hides ratingAvg while < minCountToShowRating
    detail = client.get("/api/v1/products/hand-burnished-black-clay-jebena").json()
    assert detail["deliveryMode"] == "ADMIN"
    assert "Addis Ababa" in detail["serviceCities"]
    assert detail["ratingAvg"] is None
    assert detail["ratingCount"] == 0


def test_artisans_directory_new_artisans_and_enquiry_rate_limit(
    phase3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase3_env

    artisans = client.get("/api/v1/artisans").json()
    slugs = {a["slug"] for a in artisans}
    # 3 approved artisans visible; pending 'axum-filigree-workshop' hidden
    assert slugs == {
        "selam-weaving-studio",
        "harar-mesob-collective",
        "kechene-terra-studio",
    }
    assert all(a["isNewArtisan"] is True for a in artisans)
    assert client.get("/api/v1/artisans/axum-filigree-workshop").status_code == 404

    # Artisan detail returns shop + published products + separate sales & rating fields
    harar_shop = client.get("/api/v1/artisans/harar-mesob-collective").json()
    assert harar_shop["completedSalesCount"] == 0
    assert harar_shop["ratingAvg"] is None
    assert len(harar_shop["products"]) == 1

    # Guest can submit up to 5 enquiries in window, 6th is rate-limited
    for idx in range(5):
        enq = client.post(
            "/api/v1/artisans/harar-mesob-collective/enquiries",
            json={
                "name": "Hanna Girma",
                "email": "hanna@example.com",
                "message": f"Can this mesob be woven in indigo and gold? #{idx}",
            },
        )
        assert enq.status_code == 201

    throttled = client.post(
        "/api/v1/artisans/harar-mesob-collective/enquiries",
        json={
            "name": "Hanna Girma",
            "email": "hanna@example.com",
            "message": "One more enquiry exceeding the rate limit.",
        },
    )
    assert throttled.status_code == 429


def test_wishlist_and_homepage_curation_with_audit_logs(
    phase3_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase3_env

    products = client.get("/api/v1/products").json()["items"]
    first_prod_id = products[0]["id"]

    # Wishlist requires login
    assert client.get("/api/v1/account/wishlist").status_code == 401
    assert client.post(f"/api/v1/account/wishlist/{first_prod_id}").status_code == 401

    # Customer saves product idempotently & removes it
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    assert client.post(f"/api/v1/account/wishlist/{first_prod_id}").status_code == 204
    assert client.post(f"/api/v1/account/wishlist/{first_prod_id}").status_code == 204
    wl = client.get("/api/v1/account/wishlist").json()
    assert [item["id"] for item in wl] == [first_prod_id]

    # Customer blocked from admin homepage curation
    assert client.get("/api/v1/admin/homepage").status_code == 403
    assert client.delete(f"/api/v1/account/wishlist/{first_prod_id}").status_code == 204
    assert client.get("/api/v1/account/wishlist").json() == []
    client.post("/api/v1/auth/logout")

    # Admin curates a homepage banner & featured product -> reflected on GET /api/v1/homepage
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    banner_res = client.post(
        "/api/v1/admin/homepage",
        json={
            "type": "BANNER",
            "payload": {
                "title": "Timket Craft Collection",
                "subtitle": "Handwoven cotton & ceremonial crafts from across Ethiopia.",
                "ctaLabel": "Shop textiles",
                "ctaHref": "/shop?category=clothing-and-textiles",
            },
        },
    )
    assert banner_res.status_code == 201
    banner_id = banner_res.json()["id"]

    feat_prod_res = client.post(
        "/api/v1/admin/homepage",
        json={"type": "PRODUCT", "refId": first_prod_id},
    )
    assert feat_prod_res.status_code == 201

    feed = client.get("/api/v1/homepage").json()
    assert len(feed["banners"]) == 1
    assert feed["banners"][0]["payload"]["title"] == "Timket Craft Collection"
    assert [p["id"] for p in feed["featuredProducts"]] == [first_prod_id]
    assert len(feed["newArtisans"]) == 3

    # Deactivate & delete banner -> audited
    assert (
        client.patch(
            f"/api/v1/admin/homepage/{banner_id}",
            json={"isActive": False},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/homepage").json()["banners"] == []
    assert client.delete(f"/api/v1/admin/homepage/{banner_id}").status_code == 204

    audit_actions = {
        row["action"] for row in client.get("/api/v1/admin/audit-logs").json()["items"]
    }
    assert {"homepage.create", "homepage.update", "homepage.delete"}.issubset(audit_actions)

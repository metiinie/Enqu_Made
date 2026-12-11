"""Phase 2 comprehensive tests:
- Signed uploads, MIME/size/magic-byte validation, private expiring document URLs
- Seller application -> unapproved blocked -> NEEDS_INFO -> APPROVE + emails + audit
- Product CRUD, alt-text fallback, `moderation.productsRequireReview`, approve/reject, suspend
- Ownership isolation: Seller A cannot read, edit, publish, pause, or delete Seller B's product
"""

from collections.abc import Generator
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.providers.storage.local as local_storage_module
from app.core.config import get_settings
from app.core.rate_limit import reset_rate_limits
from app.db.seed import seed_phase1
from app.db.session import get_db, unit_of_work
from app.main import create_app
from app.models import Base
from app.providers.mail import console_mailer
from app.providers.storage import LocalStorageAdapter, get_storage
from app.services.settings import invalidate_settings_cache

VALID_PNG_BYTES = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"


@pytest.fixture()
def phase2_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
    console_mailer.clear()
    invalidate_settings_cache()

    isolated_storage = LocalStorageAdapter(root_dir=tmp_path / "storage")
    monkeypatch.setattr(local_storage_module, "local_storage", isolated_storage)
    # Also patch the imported reference inside uploads router
    import app.api.v1.uploads as uploads_router_module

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

    app = create_app()

    def _override_db() -> Generator[Session, None, None]:
        yield from unit_of_work(session_factory)

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_storage] = lambda: isolated_storage

    with TestClient(app) as client:
        yield client, session_factory

    reset_rate_limits()
    console_mailer.clear()
    invalidate_settings_cache()


def _login(client: TestClient, email: str, password: str) -> dict[str, object]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return dict(res.json())


def _upload_blob(
    client: TestClient,
    *,
    purpose: str,
    content_type: str,
    data: bytes,
) -> dict[str, object]:
    sign_res = client.post(
        "/api/v1/uploads/sign",
        json={"purpose": purpose, "contentType": content_type, "sizeBytes": len(data)},
    )
    assert sign_res.status_code == 200, sign_res.text
    signed = sign_res.json()
    path = urlsplit(signed["uploadUrl"]).path
    put_res = client.put(path, content=data, headers={"Content-Type": content_type})
    assert put_res.status_code == 200, put_res.text
    return dict(signed)


def test_upload_validation_and_private_document_signed_urls(
    phase2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase2_env
    _login(client, "customer@enkumade.et", "CustomerPass!2026")

    # Customer cannot sign public product image uploads
    assert (
        client.post(
            "/api/v1/uploads/sign",
            json={"purpose": "product_image", "contentType": "image/png", "sizeBytes": 100},
        ).status_code
        == 403
    )

    # Reject wrong MIME type and oversized file for seller_document
    bad_type = client.post(
        "/api/v1/uploads/sign",
        json={"purpose": "seller_document", "contentType": "text/html", "sizeBytes": 100},
    )
    assert bad_type.status_code == 422
    assert bad_type.json()["error"]["code"] == "INVALID_FILE_TYPE"

    too_big = client.post(
        "/api/v1/uploads/sign",
        json={
            "purpose": "seller_document",
            "contentType": "application/pdf",
            "sizeBytes": 11 * 1024 * 1024,
        },
    )
    assert too_big.status_code == 422
    assert too_big.json()["error"]["code"] == "FILE_TOO_LARGE"

    # Reject spoofed magic bytes
    signed_png = client.post(
        "/api/v1/uploads/sign",
        json={"purpose": "seller_document", "contentType": "image/png", "sizeBytes": 20},
    ).json()
    spoof_res = client.put(
        urlsplit(signed_png["uploadUrl"]).path,
        content=b"not-a-real-png-header",
        headers={"Content-Type": "image/png"},
    )
    assert spoof_res.status_code == 422

    # Valid private PDF upload has no publicUrl, empty fields (raw PUT), and 404s on /public/
    sign_pdf = client.post(
        "/api/v1/uploads/sign",
        json={
            "purpose": "seller_document",
            "contentType": "application/pdf",
            "sizeBytes": len(VALID_PDF_BYTES),
        },
    )
    assert sign_pdf.status_code == 200
    assert sign_pdf.json()["fields"] == {}

    uploaded_doc = _upload_blob(
        client,
        purpose="seller_document",
        content_type="application/pdf",
        data=VALID_PDF_BYTES,
    )
    assert uploaded_doc["publicUrl"] is None
    assert uploaded_doc["fields"] == {}
    file_key = str(uploaded_doc["fileKey"])
    assert client.get(f"/api/v1/uploads/public/{file_key}").status_code == 404


def test_seller_onboarding_public_visibility_and_product_moderation_flow(
    phase2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase2_env

    # 1. Customer applies to become a seller
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    categories = client.get("/api/v1/categories").json()
    pottery_cat = next(c for c in categories if c["slug"] == "pottery")

    # Cannot attach someone else's document key
    forged = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Forged Studio",
            "city": "Addis Ababa",
            "bio": "Handcrafted clay vessels and coffee pots.",
            "categoryIds": [pottery_cat["id"]],
            "documents": [{"kind": "ID", "fileKey": "seller-docs/other-user/fake.pdf"}],
        },
    )
    assert forged.status_code == 403

    doc = _upload_blob(
        client,
        purpose="seller_document",
        content_type="application/pdf",
        data=VALID_PDF_BYTES,
    )
    apply_res = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Kechene Clay Works",
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Traditionaljebena coffee pots and contemporary stoneware from Kechene.",
            "categoryIds": [pottery_cat["id"]],
            "contactPreference": "Email",
            "documents": [{"kind": "ID", "fileKey": doc["fileKey"]}],
        },
    )
    assert apply_res.status_code == 201
    seller_id = apply_res.json()["id"]
    seller_slug = apply_res.json()["slug"]
    assert apply_res.json()["status"] == "PENDING"

    # Unapproved applicant keeps CUSTOMER role, cannot create products, and is NOT public
    assert client.get("/api/v1/auth/me").json()["role"] == "CUSTOMER"
    assert (
        client.post(
            "/api/v1/seller/products",
            json={
                "title": "Blocked Pot",
                "categoryId": pottery_cat["id"],
                "description": "Should be blocked because seller is unapproved.",
                "priceMinor": 50_000,
                "stock": 2,
            },
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/artisans/{seller_slug}").status_code == 404
    assert all(a["slug"] != seller_slug for a in client.get("/api/v1/artisans").json())

    client.post("/api/v1/auth/logout")

    # 2. Admin reviews private document via signed URL, requests info, then approves
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    queue = client.get("/api/v1/admin/sellers?status=PENDING").json()
    queued_item = next(s for s in queue["items"] if s["id"] == seller_id)
    signed_doc_url = queued_item["documents"][0]["signedUrl"]
    parsed_signed = urlsplit(signed_doc_url)
    qs = parse_qs(parsed_signed.query)

    # Admin signed URL works; tampered signature or expired timestamp fails
    doc_read = client.get(f"{parsed_signed.path}?{parsed_signed.query}")
    assert doc_read.status_code == 200
    assert doc_read.content == VALID_PDF_BYTES
    assert (
        client.get(f"{parsed_signed.path}?expires={qs['expires'][0]}&sig=tampered").status_code
        == 403
    )
    assert client.get(f"{parsed_signed.path}?expires=1&sig={qs['sig'][0]}").status_code == 403

    # Authenticated inline admin document content stream works cleanly without URL expiry
    doc_id = queued_item["documents"][0]["id"]
    doc_stream = client.get(f"/api/v1/admin/sellers/{seller_id}/documents/{doc_id}/content")
    assert doc_stream.status_code == 200
    assert doc_stream.content == VALID_PDF_BYTES
    assert doc_stream.headers["content-disposition"].startswith("inline;")
    assert (
        client.get(f"/api/v1/admin/sellers/{seller_id}/documents/missing-doc/content").status_code
        == 404
    )

    needs_info = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "NEEDS_INFO", "reason": "Please confirm studio sub-city."},
    )
    assert needs_info.status_code == 200
    assert needs_info.json()["status"] == "NEEDS_INFO"

    approved = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "APPROVE"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "APPROVED"
    assert (
        client.post(
            "/api/v1/cron/send-emails",
            headers={"X-Cron-Secret": get_settings().cron_secret},
        ).status_code
        == 200
    )
    assert len(console_mailer.outbox) == 2

    # Approved shop is now publicly visible
    assert client.get(f"/api/v1/artisans/{seller_slug}").status_code == 200
    client.post("/api/v1/auth/logout")

    # 3. Newly approved seller signs in (now SELLER), uploads photo, submits listing
    me_after = _login(client, "customer@enkumade.et", "CustomerPass!2026")
    assert me_after["role"] == "SELLER"

    img_upload = _upload_blob(
        client,
        purpose="product_image",
        content_type="image/png",
        data=VALID_PNG_BYTES,
    )

    # Reject float priceMinor
    assert (
        client.post(
            "/api/v1/seller/products",
            json={
                "title": "Float Jebena",
                "categoryId": pottery_cat["id"],
                "description": "Hand-burnished black clay jebena coffee pot.",
                "priceMinor": 850.5,
                "stock": 5,
            },
        ).status_code
        == 422
    )

    create_prod = client.post(
        "/api/v1/seller/products",
        json={
            "title": "Hand-Burnished Black Jebena",
            "categoryId": pottery_cat["id"],
            "description": "Traditional Ethiopian clay coffee pot fired and burnished by hand.",
            "materials": "Kechene terracotta clay",
            "dimensions": "26 cm height",
            "priceMinor": 185_000,
            "stock": 4,
            "images": [{"url": img_upload["publicUrl"], "alt": "", "position": 0}],
            "submitForPublish": True,
        },
    )
    assert create_prod.status_code == 201
    prod_data = create_prod.json()
    prod_id = prod_data["id"]
    prod_slug = prod_data["slug"]
    # moderation.productsRequireReview defaults to True -> PENDING_REVIEW
    assert prod_data["status"] == "PENDING_REVIEW"
    # Blank alt text auto-filled from product title
    assert prod_data["images"][0]["alt"] == "Hand-Burnished Black Jebena"
    # Not visible publicly while PENDING_REVIEW
    assert client.get(f"/api/v1/products/{prod_slug}").status_code == 404
    client.post("/api/v1/auth/logout")

    # 4. Admin rejects, then approves listing -> becomes PUBLISHED and visible publicly
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    rej = client.post(
        f"/api/v1/admin/products/{prod_id}/moderation",
        json={"decision": "REJECT", "reason": "Add exact spout capacity in description."},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "REJECTED"

    pub = client.post(
        f"/api/v1/admin/products/{prod_id}/moderation",
        json={"decision": "APPROVE"},
    )
    assert pub.status_code == 200
    assert pub.json()["status"] == "PUBLISHED"

    # Now publicly visible on both /products and /artisans/{slug} with 5% commission added
    pub_detail = client.get(f"/api/v1/products/{prod_slug}")
    assert pub_detail.status_code == 200
    assert pub_detail.json()["priceMinor"] == 194_250
    assert len(client.get(f"/api/v1/artisans/{seller_slug}").json()["products"]) == 1

    # Suspending seller hides shop AND pauses published products
    susp = client.post(
        f"/api/v1/admin/sellers/{seller_id}/decision",
        json={"decision": "SUSPEND", "reason": "Verification renewal overdue."},
    )
    assert susp.status_code == 200
    assert client.get(f"/api/v1/artisans/{seller_slug}").status_code == 404
    assert client.get(f"/api/v1/products/{prod_slug}").status_code == 404

    # Audit log contains all seller and product moderation actions
    audit_actions = {
        item["action"] for item in client.get("/api/v1/admin/audit-logs").json()["items"]
    }
    assert {
        "seller.needs_info",
        "seller.approve",
        "seller.suspend",
        "product.reject",
        "product.approve",
    }.issubset(audit_actions)


def test_seller_cannot_read_or_modify_another_sellers_product_and_direct_publish_setting(
    phase2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase2_env

    # Admin disables moderation.productsRequireReview so approved sellers publish directly,
    # and approves customer@enkumade.et as a second seller ("Seller B")
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/moderation.productsRequireReview", json={"value": False})
    categories = client.get("/api/v1/categories").json()
    textiles_cat = next(c for c in categories if c["slug"] == "clothing-and-textiles")
    client.post("/api/v1/auth/logout")

    # Seller A (`seller@enkumade.et`, seeded APPROVED) creates & publishes a product directly
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    img_a = _upload_blob(
        client,
        purpose="product_image",
        content_type="image/png",
        data=VALID_PNG_BYTES,
    )
    prod_a = client.post(
        "/api/v1/seller/products",
        json={
            "title": "Gabi Cotton Throw",
            "categoryId": textiles_cat["id"],
            "description": "Four-layer handspun Ethiopian cotton gabi blanket.",
            "priceMinor": 320_000,
            "stock": 3,
            "images": [{"url": img_a["publicUrl"], "alt": "Handwoven Gabi", "position": 0}],
            "submitForPublish": True,
        },
    )
    assert prod_a.status_code == 201
    prod_a_id = prod_a.json()["id"]
    # Because moderation.productsRequireReview is False, status is immediately PUBLISHED
    assert prod_a.json()["status"] == "PUBLISHED"
    client.post("/api/v1/auth/logout")

    # Create & approve Seller B
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    doc_b = _upload_blob(
        client,
        purpose="seller_document",
        content_type="application/pdf",
        data=VALID_PDF_BYTES,
    )
    app_b = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Harar Basketry",
            "city": "Harar",
            "bio": "Coiled grass baskets handwoven in Harar.",
            "categoryIds": [textiles_cat["id"]],
            "documents": [{"kind": "ID", "fileKey": doc_b["fileKey"]}],
        },
    ).json()
    client.post("/api/v1/auth/logout")

    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.post(f"/api/v1/admin/sellers/{app_b['id']}/decision", json={"decision": "APPROVE"})
    client.post("/api/v1/auth/logout")

    # Seller B signs in and tries to read/edit/publish/pause/delete Seller A's product -> 404
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    assert client.get("/api/v1/seller/products").json() == []
    assert client.get(f"/api/v1/seller/products/{prod_a_id}").status_code == 404
    assert (
        client.patch(
            f"/api/v1/seller/products/{prod_a_id}",
            json={"title": "Hijacked Title", "priceMinor": 100},
        ).status_code
        == 404
    )
    assert client.post(f"/api/v1/seller/products/{prod_a_id}/publish").status_code == 404
    assert client.post(f"/api/v1/seller/products/{prod_a_id}/pause").status_code == 404
    assert client.delete(f"/api/v1/seller/products/{prod_a_id}").status_code == 404


def test_published_jewellery_visibility_republish_idempotency_and_public_settings(
    phase2_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = phase2_env

    # 1. Public settings expose productsRequireReview flag cleanly
    pub_settings_initial = client.get("/api/v1/settings/public")
    assert pub_settings_initial.status_code == 200
    assert pub_settings_initial.json()["productsRequireReview"] is True

    # 2. Admin disables product review so seller listings publish directly to buyer pages
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    toggle = client.put(
        "/api/v1/admin/settings/moderation.productsRequireReview",
        json={"value": False},
    )
    assert toggle.status_code == 200
    assert client.get("/api/v1/settings/public").json()["productsRequireReview"] is False
    client.post("/api/v1/auth/logout")

    # 3. Approved seller posts a Jewellery item -> immediately visible across buyer endpoints
    _login(client, "seller@enkumade.et", "SellerPass!2026")
    categories = client.get("/api/v1/categories").json()
    jewellery_cat = next(c for c in categories if c["slug"] == "jewellery")
    img = _upload_blob(
        client,
        purpose="product_image",
        content_type="image/png",
        data=VALID_PNG_BYTES,
    )
    created = client.post(
        "/api/v1/seller/products",
        json={
            "title": "Axum Filigree Cross Necklace",
            "categoryId": jewellery_cat["id"],
            "description": "Hand-forged Ethiopian silver filigree cross pendant on braided cord.",
            "priceMinor": 220_000,
            "stock": 3,
            "images": [{"url": img["publicUrl"], "alt": "Silver Cross", "position": 0}],
            "submitForPublish": True,
        },
    )
    assert created.status_code == 201
    prod = created.json()
    assert prod["status"] == "PUBLISHED"
    prod_id = prod["id"]
    prod_slug = prod["slug"]
    client.post("/api/v1/auth/logout")

    shop_jewellery = client.get("/api/v1/products?category=jewellery")
    assert shop_jewellery.status_code == 200
    assert any(item["id"] == prod_id for item in shop_jewellery.json()["items"])
    assert client.get(f"/api/v1/products/{prod_slug}").status_code == 200
    artisan_shop = client.get("/api/v1/artisans/selam-weaving-studio").json()
    assert any(item["id"] == prod_id for item in artisan_shop["products"])
    homepage_feed = client.get("/api/v1/homepage").json()
    assert any(item["id"] == prod_id for item in homepage_feed["newArrivals"])

    # 4. Re-enabling moderation keeps already-PUBLISHED items live on /publish and /resume
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    client.put("/api/v1/admin/settings/moderation.productsRequireReview", json={"value": True})
    client.post("/api/v1/auth/logout")

    _login(client, "seller@enkumade.et", "SellerPass!2026")
    still_published = client.post(f"/api/v1/seller/products/{prod_id}/publish")
    assert still_published.status_code == 200
    assert still_published.json()["status"] == "PUBLISHED"

    paused = client.post(f"/api/v1/seller/products/{prod_id}/pause")
    assert paused.status_code == 200
    assert paused.json()["status"] == "PAUSED"

    resumed = client.post(f"/api/v1/seller/products/{prod_id}/resume")
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "PUBLISHED"
    client.post("/api/v1/auth/logout")

    assert client.get(f"/api/v1/products/{prod_slug}").status_code == 200

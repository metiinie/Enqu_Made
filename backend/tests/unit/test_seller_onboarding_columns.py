"""Tests for expanded seller onboarding columns, seller photo upload, and separate docs."""

from collections.abc import Generator
from pathlib import Path
from urllib.parse import urlsplit

import pytest
import sqlalchemy as sa
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.api.v1.uploads as uploads_router_module
import app.providers.storage.local as local_storage_module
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
def onboarding_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    reset_rate_limits()
    console_mailer.clear()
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


def _login(client: TestClient, email: str, password: str) -> None:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text


def _upload(client: TestClient, *, purpose: str, content_type: str, data: bytes) -> dict[str, str]:
    sign_res = client.post(
        "/api/v1/uploads/sign",
        json={"purpose": purpose, "contentType": content_type, "sizeBytes": len(data)},
    )
    assert sign_res.status_code == 200, sign_res.text
    signed = sign_res.json()
    put_res = client.put(
        urlsplit(signed["uploadUrl"]).path,
        content=data,
        headers={"Content-Type": content_type},
    )
    assert put_res.status_code == 200, put_res.text
    return dict(signed)


def test_seller_photo_and_onboarding_columns_end_to_end(
    onboarding_env: tuple[TestClient, sessionmaker[Session]],
) -> None:
    client, _ = onboarding_env
    _login(client, "customer@enkumade.et", "CustomerPass!2026")

    # 1. Customer can upload a public seller portrait photo via seller_photo
    bad_photo = client.post(
        "/api/v1/uploads/sign",
        json={"purpose": "seller_photo", "contentType": "application/pdf", "sizeBytes": 128},
    )
    assert bad_photo.status_code == 422

    photo = _upload(client, purpose="seller_photo", content_type="image/png", data=VALID_PNG_BYTES)
    assert photo["publicUrl"]

    id_doc = _upload(
        client, purpose="seller_document", content_type="image/png", data=VALID_PNG_BYTES
    )
    lic_doc = _upload(
        client, purpose="seller_document", content_type="application/pdf", data=VALID_PDF_BYTES
    )

    cats = client.get("/api/v1/categories").json()
    cat_id = cats[0]["id"]

    # 2. Submit seller application with photo, separate ID & license docs, and extra columns
    apply_res = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Addis Weaver Studio",
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Traditional hand-loomed cotton textiles from Shiro Meda.",
            "categoryIds": [cat_id],
            "contactPreference": "Phone",
            "ownerFullName": "Meron Tadesse",
            "contactPhone": "+251911223344",
            "workshopAddress": "Gullele Sub-city, Woreda 06, Shiro Meda",
            "nationalIdNumber": "FIN-12345678",
            "businessLicenseNumber": "BL-AA-90210",
            "yearsExperience": 9,
            "profileImageUrl": photo["publicUrl"],
            "documents": [
                {"kind": "ID", "fileKey": id_doc["fileKey"], "originalFilename": "fayda-id.png"},
                {
                    "kind": "BUSINESS_LICENSE",
                    "fileKey": lic_doc["fileKey"],
                    "originalFilename": "trade-license.pdf",
                },
            ],
        },
    )
    assert apply_res.status_code == 201, apply_res.text
    created = apply_res.json()
    assert created["profileImageUrl"] == photo["publicUrl"]
    assert created["ownerFullName"] == "Meron Tadesse"
    assert created["contactPhone"] == "+251911223344"
    assert created["workshopAddress"] == "Gullele Sub-city, Woreda 06, Shiro Meda"
    assert created["nationalIdNumber"] == "FIN-12345678"
    assert created["businessLicenseNumber"] == "BL-AA-90210"
    assert created["yearsExperience"] == 9
    assert created["documentCount"] == 2
    assert len(created["documents"]) == 2
    for doc_summary in created["documents"]:
        assert "fileKey" not in doc_summary
    assert {d["kind"]: d["originalFilename"] for d in created["documents"]} == {
        "ID": "fayda-id.png",
        "BUSINESS_LICENSE": "trade-license.pdf",
    }

    # 3. Admin requests info, seller keeps ID doc while uploading a replacement Business License
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    sellers_res = client.get("/api/v1/admin/sellers")
    assert sellers_res.status_code == 200
    admin_row = next(
        item for item in sellers_res.json()["items"] if item["shopName"] == "Addis Weaver Studio"
    )
    assert admin_row["profileImageUrl"] == photo["publicUrl"]
    assert admin_row["ownerFullName"] == "Meron Tadesse"
    assert admin_row["contactPhone"] == "+251911223344"
    assert admin_row["workshopAddress"] == "Gullele Sub-city, Woreda 06, Shiro Meda"
    assert admin_row["nationalIdNumber"] == "FIN-12345678"
    assert admin_row["businessLicenseNumber"] == "BL-AA-90210"
    assert admin_row["yearsExperience"] == 9
    assert {d["kind"]: d["originalFilename"] for d in admin_row["documents"]} == {
        "ID": "fayda-id.png",
        "BUSINESS_LICENSE": "trade-license.pdf",
    }

    needs_info = client.post(
        f"/api/v1/admin/sellers/{admin_row['id']}/decision",
        json={"decision": "NEEDS_INFO", "reason": "Upload clearer business license."},
    )
    assert needs_info.status_code == 200

    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    my_app = client.get("/api/v1/sellers/my-application").json()["application"]
    kept_id_doc = next(d for d in my_app["documents"] if d["kind"] == "ID")
    new_lic = _upload(
        client, purpose="seller_document", content_type="application/pdf", data=VALID_PDF_BYTES
    )
    resubmit = client.post(
        "/api/v1/sellers/apply",
        json={
            "shopName": "Addis Weaver Studio",
            "city": "Addis Ababa",
            "region": "Addis Ababa",
            "bio": "Traditional hand-loomed cotton textiles from Shiro Meda.",
            "categoryIds": [cat_id],
            "keepDocumentIds": [kept_id_doc["id"]],
            "documents": [
                {
                    "kind": "BUSINESS_LICENSE",
                    "fileKey": new_lic["fileKey"],
                    "originalFilename": "renewed-license.pdf",
                }
            ],
        },
    )
    assert resubmit.status_code == 201, resubmit.text
    resub_json = resubmit.json()
    assert resub_json["documentCount"] == 2
    assert {d["kind"]: d["originalFilename"] for d in resub_json["documents"]} == {
        "ID": "fayda-id.png",
        "BUSINESS_LICENSE": "renewed-license.pdf",
    }

    # 4. Approve seller and verify public artisan endpoint exposes photo + experience but NO PII
    _login(client, "admin@enkumade.et", "AdminPass!2026")
    approve = client.post(
        f"/api/v1/admin/sellers/{admin_row['id']}/decision",
        json={"decision": "APPROVE"},
    )
    assert approve.status_code == 200

    public_artisan = client.get(f"/api/v1/artisans/{admin_row['slug']}").json()
    assert public_artisan["profileImageUrl"] == photo["publicUrl"]
    assert public_artisan["yearsExperience"] == 9
    for sensitive_key in (
        "nationalIdNumber",
        "businessLicenseNumber",
        "workshopAddress",
        "contactPhone",
        "ownerFullName",
        "documents",
    ):
        assert sensitive_key not in public_artisan

    # 5. Approved seller can update studio owner/phone/address/experience via PATCH /seller/shop
    _login(client, "customer@enkumade.et", "CustomerPass!2026")
    patch_res = client.patch(
        "/api/v1/seller/shop",
        json={
            "contactPhone": "+251922001122",
            "workshopAddress": "Gullele Sub-city, Woreda 07",
            "yearsExperience": 10,
        },
    )
    assert patch_res.status_code == 200, patch_res.text
    patched = patch_res.json()
    assert patched["contactPhone"] == "+251922001122"
    assert patched["workshopAddress"] == "Gullele Sub-city, Woreda 07"
    assert patched["yearsExperience"] == 10

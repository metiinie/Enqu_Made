from typing import Any, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import Field, model_validator
from sqlalchemy.orm import Session

from app.auth.guards import require_user, verify_csrf_origin
from app.core.errors import ForbiddenError, NotFoundError, ValidationAppError
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.enums import Role
from app.models.user import User
from app.providers.storage import (
    DOCUMENT_CONTENT_TYPES,
    IMAGE_CONTENT_TYPES,
    StorageAdapter,
    get_storage,
    local_storage,
)
from app.schemas.base import CamelModel
from app.services import media_blobs as media_blobs_service
from app.services import settings as settings_service

router = APIRouter(prefix="/uploads", tags=["uploads"])

UploadPurpose = Literal[
    "product_image",
    "product-image",
    "shop_image",
    "shop-image",
    "seller_photo",
    "seller-photo",
    "seller_document",
    "verification-doc",
]


class SignUploadRequest(CamelModel):
    purpose: UploadPurpose
    content_type: str = Field(min_length=3, max_length=80)
    size_bytes: int | None = Field(default=None, gt=0)
    size: int | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def ensure_size(self) -> "SignUploadRequest":
        if self.size_bytes is None and self.size is not None:
            self.size_bytes = self.size
        if self.size_bytes is None or self.size_bytes <= 0:
            raise ValueError("sizeBytes (or size) must be greater than 0.")
        return self


class SignUploadResponse(CamelModel):
    upload_url: str
    file_key: str
    public_url: str | None = None
    fields: dict[str, Any] = {}


class LocalUploadResult(CamelModel):
    file_key: str
    public_url: str | None = None
    content_type: str | None = None


@router.post(
    "/sign",
    response_model=SignUploadResponse,
    dependencies=[
        Depends(rate_limit("uploads.sign", limit=30, window_seconds=300, key_by_user=True))
    ],
)
def sign_upload(
    payload: SignUploadRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage),
) -> SignUploadResponse:
    purpose_norm = payload.purpose.replace("-", "_")
    setting_key = (
        "uploads.maxDocMb"
        if purpose_norm in {"seller_document", "verification_doc"}
        else "uploads.maxImageMb"
    )
    max_mb = int(settings_service.get_setting_value(db, setting_key))
    max_bytes = max_mb * 1024 * 1024
    normalized_ct = payload.content_type.strip().lower()
    declared_size = payload.size_bytes or 0

    if declared_size > max_bytes:
        raise ValidationAppError(
            f"File size exceeds the {max_mb} MB limit.",
            code="FILE_TOO_LARGE",
        )

    if purpose_norm in {"product_image", "shop_image"}:
        if user.role not in {Role.SELLER, Role.ADMIN}:
            raise ForbiddenError("Only sellers and admins can upload shop or product images.")
        if normalized_ct not in IMAGE_CONTENT_TYPES:
            raise ValidationAppError(
                "Only JPEG, PNG, and WebP images are allowed.",
                code="INVALID_FILE_TYPE",
            )
        folder = "products" if purpose_norm == "product_image" else "shops"
        signed = storage.create_signed_upload(
            folder=folder,
            content_type=normalized_ct,
            max_bytes=max_bytes,
            private=False,
        )
    elif purpose_norm == "seller_photo":
        if normalized_ct not in IMAGE_CONTENT_TYPES:
            raise ValidationAppError(
                "Seller photo must be a JPEG, PNG, or WebP image.",
                code="INVALID_FILE_TYPE",
            )
        signed = storage.create_signed_upload(
            folder=f"sellers/{user.id}",
            content_type=normalized_ct,
            max_bytes=max_bytes,
            private=False,
        )
    elif purpose_norm in {"seller_document", "verification_doc"}:
        if normalized_ct not in DOCUMENT_CONTENT_TYPES:
            raise ValidationAppError(
                "Verification documents must be JPEG, PNG, WebP, or PDF.",
                code="INVALID_FILE_TYPE",
            )
        signed = storage.create_signed_upload(
            folder=f"seller-docs/{user.id}",
            content_type=normalized_ct,
            max_bytes=max_bytes,
            private=True,
        )
    else:
        raise ValidationAppError("Unsupported upload purpose.")

    return SignUploadResponse(
        upload_url=signed.upload_url,
        file_key=signed.file_key,
        public_url=signed.public_url,
        fields=signed.fields,
    )


@router.put("/local/{token}", response_model=LocalUploadResult)
async def upload_local_blob(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
) -> LocalUploadResult:
    verify_csrf_origin(request)
    body = await request.body()
    stored = local_storage.store_uploaded_bytes(
        token=token,
        declared_content_type=request.headers.get("content-type"),
        body=body,
    )
    file_key = str(stored["file_key"])
    is_private = stored["public_url"] is None
    bucket = "private" if is_private else "public"
    clean_bytes, resolved_ct = (
        local_storage.read_private_file_by_key(file_key=file_key)
        if is_private
        else local_storage.read_public_file(file_key)
    )
    media_blobs_service.save_stored_blob(
        db,
        file_key=file_key,
        bucket=bucket,
        content_type=str(stored["content_type"] or resolved_ct),
        data=clean_bytes,
    )
    return LocalUploadResult(
        file_key=file_key,
        public_url=stored["public_url"],
        content_type=stored["content_type"],
    )


@router.get("/public/{file_key:path}")
def serve_public_blob(
    file_key: str,
    db: Session = Depends(get_db),
) -> Response:
    try:
        content, media_type = local_storage.read_public_file(file_key)
    except NotFoundError:
        loaded = media_blobs_service.load_stored_blob(db, file_key=file_key, bucket="public")
        if loaded is None:
            raise
        content, media_type = loaded
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "Cross-Origin-Resource-Policy": "cross-origin",
        },
    )


@router.get("/private/{file_key:path}")
def serve_private_blob(
    file_key: str,
    expires: int = Query(...),
    sig: str = Query(...),
    db: Session = Depends(get_db),
) -> Response:
    local_storage.verify_private_read_signature(file_key=file_key, expires=expires, sig=sig)
    try:
        content, media_type = local_storage.read_private_file_by_key(file_key=file_key)
    except NotFoundError:
        loaded = media_blobs_service.load_stored_blob(db, file_key=file_key, bucket="private")
        if loaded is None:
            raise
        content, media_type = loaded
    return Response(
        content=content,
        media_type=media_type,
        headers={"Cache-Control": "private, no-store"},
    )

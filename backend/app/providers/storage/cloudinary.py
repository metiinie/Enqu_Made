"""Cloudinary StorageAdapter with signed direct uploads and expiring private read URLs."""

import hashlib
import time
from urllib.parse import urlencode
from uuid import uuid4

from app.core.config import get_settings
from app.providers.storage.types import SignedUpload


def _cloudinary_credentials() -> tuple[str, str, str]:
    settings = get_settings()
    cloud_name = settings.storage_cloud_name.strip()
    api_key = settings.storage_api_key.strip()
    api_secret = settings.storage_api_secret.strip()
    if not cloud_name or not api_key or not api_secret:
        raise RuntimeError(
            "Cloudinary requires STORAGE_CLOUD_NAME, STORAGE_API_KEY, and STORAGE_API_SECRET."
        )
    return cloud_name, api_key, api_secret


def _sign_cloudinary_params(params: dict[str, str | int], api_secret: str) -> str:
    serialized = "&".join(f"{k}={params[k]}" for k in sorted(params))
    return hashlib.sha1(f"{serialized}{api_secret}".encode()).hexdigest()


def _cloudinary_extension(content_type: str) -> str:
    mapping = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "application/pdf": ".pdf",
    }
    return mapping.get(content_type.strip().lower(), "")


class CloudinaryStorageAdapter:
    """Signs direct browser uploads and expiring admin read URLs via Cloudinary API."""

    def create_signed_upload(
        self,
        *,
        folder: str,
        content_type: str,
        max_bytes: int,  # noqa: ARG002 - enforced by Cloudinary upload presets/validation
        private: bool = False,
    ) -> SignedUpload:
        cloud_name, api_key, api_secret = _cloudinary_credentials()
        cleaned_folder = folder.strip().strip("/")
        normalized_ct = content_type.strip().lower()
        is_pdf = normalized_ct == "application/pdf"
        ext = _cloudinary_extension(normalized_ct)
        stem = f"{cleaned_folder}/{uuid4().hex}"
        if is_pdf:
            # Raw PDFs keep `.pdf` in `public_id` and bypass Cloudinary image PDF blocks.
            public_id = f"{stem}.pdf"
            file_key = public_id
            upload_endpoint = f"https://api.cloudinary.com/v1_1/{cloud_name}/raw/upload"
            resource_type = "raw"
        else:
            public_id = stem
            file_key = f"{stem}{ext}" if (private and ext) else stem
            upload_endpoint = f"https://api.cloudinary.com/v1_1/{cloud_name}/auto/upload"
            resource_type = "image"

        delivery_type = "authenticated" if private else "upload"
        timestamp = int(time.time())

        sign_params: dict[str, str | int] = {
            "public_id": public_id,
            "timestamp": timestamp,
            "type": delivery_type,
        }
        signature = _sign_cloudinary_params(sign_params, api_secret)

        public_url = (
            None
            if private
            else f"https://res.cloudinary.com/{cloud_name}/{resource_type}/upload/{file_key}"
        )

        return SignedUpload(
            upload_url=upload_endpoint,
            file_key=file_key,
            public_url=public_url,
            fields={
                "api_key": api_key,
                "public_id": public_id,
                "timestamp": str(timestamp),
                "type": delivery_type,
                "signature": signature,
            },
        )

    def create_signed_read_url(self, *, file_key: str, expires_seconds: int = 300) -> str:
        cloud_name, api_key, api_secret = _cloudinary_credentials()
        cleaned_key = file_key.strip().lstrip("/")
        timestamp = int(time.time()) + max(30, min(int(expires_seconds), 3600))
        lowered = cleaned_key.lower()

        if lowered.endswith(".pdf"):
            resource_type = "raw"
            public_id = cleaned_key
            fmt: str | None = None
        elif "." in cleaned_key.rsplit("/", 1)[-1]:
            resource_type = "image"
            stem, raw_ext = cleaned_key.rsplit(".", 1)
            public_id = stem
            fmt = "jpg" if raw_ext.lower() == "jpeg" else raw_ext.lower()
        else:
            resource_type = "image"
            public_id = cleaned_key
            fmt = None

        sign_params: dict[str, str | int] = {
            "attachment": "false",
            "public_id": public_id,
            "timestamp": timestamp,
            "type": "authenticated",
        }
        if fmt:
            sign_params["format"] = fmt
        signature = _sign_cloudinary_params(sign_params, api_secret)

        query_params: dict[str, str] = {
            "api_key": api_key,
            "attachment": "false",
            "public_id": public_id,
            "signature": signature,
            "timestamp": str(timestamp),
            "type": "authenticated",
        }
        if fmt:
            query_params["format"] = fmt
        query = urlencode(query_params)
        return f"https://api.cloudinary.com/v1_1/{cloud_name}/{resource_type}/download?{query}"


cloudinary_storage = CloudinaryStorageAdapter()

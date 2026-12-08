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
        file_key = f"{cleaned_folder}/{uuid4().hex}"
        delivery_type = "authenticated" if private else "upload"
        timestamp = int(time.time())

        sign_params: dict[str, str | int] = {
            "public_id": file_key,
            "timestamp": timestamp,
            "type": delivery_type,
        }
        signature = _sign_cloudinary_params(sign_params, api_secret)

        resource_type = "raw" if content_type.strip().lower() == "application/pdf" else "image"
        public_url = (
            None
            if private
            else f"https://res.cloudinary.com/{cloud_name}/{resource_type}/upload/{file_key}"
        )

        return SignedUpload(
            upload_url=f"https://api.cloudinary.com/v1_1/{cloud_name}/auto/upload",
            file_key=file_key,
            public_url=public_url,
            fields={
                "api_key": api_key,
                "public_id": file_key,
                "timestamp": str(timestamp),
                "type": delivery_type,
                "signature": signature,
            },
        )

    def create_signed_read_url(self, *, file_key: str, expires_seconds: int = 300) -> str:
        cloud_name, api_key, api_secret = _cloudinary_credentials()
        cleaned_key = file_key.strip().lstrip("/")
        timestamp = int(time.time()) + max(30, min(int(expires_seconds), 3600))
        sign_params: dict[str, str | int] = {
            "attachment": "false",
            "public_id": cleaned_key,
            "timestamp": timestamp,
            "type": "authenticated",
        }
        signature = _sign_cloudinary_params(sign_params, api_secret)
        query = urlencode(
            {
                "api_key": api_key,
                "attachment": "false",
                "public_id": cleaned_key,
                "signature": signature,
                "timestamp": str(timestamp),
                "type": "authenticated",
            }
        )
        return f"https://api.cloudinary.com/v1_1/{cloud_name}/image/download?{query}"


cloudinary_storage = CloudinaryStorageAdapter()

from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.providers.storage.cloudinary import CloudinaryStorageAdapter, cloudinary_storage
from app.providers.storage.local import (
    DOCUMENT_CONTENT_TYPES,
    IMAGE_CONTENT_TYPES,
    LocalStorageAdapter,
    local_storage,
)
from app.providers.storage.types import SignedUpload, StorageAdapter


def get_storage() -> StorageAdapter:
    name = get_settings().storage_provider.strip().lower()
    if name == "local":
        return local_storage
    if name == "cloudinary":
        return cloudinary_storage
    raise NotFoundError(f"Storage provider '{name}' is not configured.")


__all__ = [
    "CloudinaryStorageAdapter",
    "DOCUMENT_CONTENT_TYPES",
    "IMAGE_CONTENT_TYPES",
    "LocalStorageAdapter",
    "SignedUpload",
    "StorageAdapter",
    "cloudinary_storage",
    "get_storage",
    "local_storage",
]

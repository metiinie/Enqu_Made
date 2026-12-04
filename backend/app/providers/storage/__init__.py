from app.providers.storage.local import (
    DOCUMENT_CONTENT_TYPES,
    IMAGE_CONTENT_TYPES,
    LocalStorageAdapter,
    local_storage,
)
from app.providers.storage.types import SignedUpload, StorageAdapter


def get_storage() -> StorageAdapter:
    return local_storage


__all__ = [
    "DOCUMENT_CONTENT_TYPES",
    "IMAGE_CONTENT_TYPES",
    "LocalStorageAdapter",
    "SignedUpload",
    "StorageAdapter",
    "get_storage",
    "local_storage",
]

from typing import Any, Protocol

from pydantic import BaseModel


class SignedUpload(BaseModel):
    upload_url: str
    file_key: str
    public_url: str | None = None
    fields: dict[str, Any] = {}


class StorageAdapter(Protocol):
    def create_signed_upload(
        self,
        *,
        folder: str,
        content_type: str,
        max_bytes: int,
        private: bool = False,
    ) -> SignedUpload: ...

    def create_signed_read_url(self, *, file_key: str, expires_seconds: int = 300) -> str: ...

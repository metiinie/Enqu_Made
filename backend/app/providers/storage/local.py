"""Local/dev StorageAdapter with HMAC-signed upload tokens, server-side MIME/magic-byte
and size enforcement, EXIF/GPS metadata stripping, public media serving, and expiring
private admin URLs (`docs/ARCHITECTURE.md` §6).
"""

import base64
import hashlib
import hmac
import json
import struct
import time
from pathlib import Path
from uuid import uuid4

from app.core.config import get_settings
from app.core.exceptions import ForbiddenError, NotFoundError, ValidationAppError
from app.providers.storage.types import SignedUpload

IMAGE_CONTENT_TYPES: frozenset[str] = frozenset({"image/jpeg", "image/png", "image/webp"})
DOCUMENT_CONTENT_TYPES: frozenset[str] = frozenset(
    {"image/jpeg", "image/png", "image/webp", "application/pdf"}
)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def _hmac_hex(message: bytes) -> str:
    secret = get_settings().secret_key.encode("utf-8")
    return hmac.new(secret, message, hashlib.sha256).hexdigest()


def _extension_for_content_type(content_type: str) -> str:
    mapping = {
        "image/jpeg": ".jpg",
        "image/png": ".png",
        "image/webp": ".webp",
        "application/pdf": ".pdf",
    }
    ext = mapping.get(content_type)
    if ext is None:
        raise ValidationAppError(
            f"Unsupported upload content type: {content_type}", code="UPLOAD_REJECTED"
        )
    return ext


def verify_magic_bytes(content_type: str, data: bytes) -> None:
    """Verify file header bytes match the declared content type."""
    if len(data) < 4:
        raise ValidationAppError("Uploaded file is empty or corrupted.", code="UPLOAD_REJECTED")

    if content_type == "image/jpeg":
        if not data.startswith(b"\xff\xd8\xff"):
            raise ValidationAppError(
                "File content does not match image/jpeg.", code="UPLOAD_REJECTED"
            )
    elif content_type == "image/png":
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValidationAppError(
                "File content does not match image/png.", code="UPLOAD_REJECTED"
            )
    elif content_type == "image/webp":
        if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
            raise ValidationAppError(
                "File content does not match image/webp.", code="UPLOAD_REJECTED"
            )
    elif content_type == "application/pdf":
        if not data.startswith(b"%PDF-"):
            raise ValidationAppError(
                "File content does not match application/pdf.", code="UPLOAD_REJECTED"
            )
    else:
        raise ValidationAppError(
            f"Unsupported content type: {content_type}", code="UPLOAD_REJECTED"
        )


def strip_image_exif(content_type: str, data: bytes) -> bytes:
    """Remove EXIF/GPS/XMP metadata segments from JPEG, PNG, and WebP images."""
    if content_type == "image/jpeg" and data.startswith(b"\xff\xd8"):
        out = bytearray(b"\xff\xd8")
        pos = 2
        length = len(data)
        while pos + 1 < length:
            if data[pos] != 0xFF:
                out.extend(data[pos:])
                break
            while pos < length and data[pos] == 0xFF:
                pos += 1
            if pos >= length:
                break
            marker = data[pos]
            pos += 1
            # SOS (0xDA) or EOI (0xD9): copy remainder of scan stream untouched
            if marker in (0xDA, 0xD9) or (0xD0 <= marker <= 0xD7) or marker == 0x01:
                out.extend(bytes([0xFF, marker]))
                if marker == 0xDA:
                    out.extend(data[pos:])
                    break
                continue
            if pos + 2 > length:
                out.extend(bytes([0xFF, marker]) + data[pos:])
                break
            seg_len = struct.unpack(">H", data[pos : pos + 2])[0]
            if seg_len < 2 or pos + seg_len > length:
                out.extend(bytes([0xFF, marker]) + data[pos:])
                break
            # Strip APP1 (EXIF/XMP = 0xE1), APP13 (IPTC = 0xED), and COM (0xFE)
            if marker not in (0xE1, 0xED, 0xFE):
                out.extend(bytes([0xFF, marker]))
                out.extend(data[pos : pos + seg_len])
            pos += seg_len
        return bytes(out)

    if content_type == "image/png" and data.startswith(b"\x89PNG\r\n\x1a\n"):
        out = bytearray(b"\x89PNG\r\n\x1a\n")
        pos = 8
        length = len(data)
        strip_chunks = {b"eXIf", b"tEXt", b"iTXt", b"zTXt"}
        while pos + 8 <= length:
            chunk_len = struct.unpack(">I", data[pos : pos + 4])[0]
            chunk_type = data[pos + 4 : pos + 8]
            total_chunk = 12 + chunk_len
            if pos + total_chunk > length:
                out.extend(data[pos:])
                break
            if chunk_type not in strip_chunks:
                out.extend(data[pos : pos + total_chunk])
            pos += total_chunk
        return bytes(out)

    if (
        content_type == "image/webp"
        and len(data) >= 12
        and data[:4] == b"RIFF"
        and data[8:12] == b"WEBP"
    ):
        pos = 12
        length = len(data)
        kept = bytearray()
        while pos + 8 <= length:
            fourcc = data[pos : pos + 4]
            chunk_size = struct.unpack("<I", data[pos + 4 : pos + 8])[0]
            padded = chunk_size + (chunk_size % 2)
            if pos + 8 + padded > length:
                kept.extend(data[pos:])
                break
            if fourcc not in {b"EXIF", b"XMP "}:
                kept.extend(data[pos : pos + 8 + padded])
            pos += 8 + padded
        riff_size = 4 + len(kept)
        return b"RIFF" + struct.pack("<I", riff_size) + b"WEBP" + bytes(kept)

    return data


class LocalStorageAdapter:
    """Stores uploaded blobs under a local media directory (default `.local_storage`)."""

    def __init__(self, root_dir: Path | None = None) -> None:
        self.root_dir = root_dir or (Path(__file__).resolve().parents[3] / ".local_storage")

    def _resolve_safe_path(self, bucket: str, file_key: str) -> Path:
        cleaned = file_key.strip().lstrip("/\\")
        if ".." in cleaned or "\\" in cleaned:
            raise ValidationAppError("Invalid storage file key.")
        base = (self.root_dir / bucket).resolve()
        target = (base / cleaned).resolve()
        if not target.is_relative_to(base):
            raise ValidationAppError("Invalid storage file key.")
        return target

    def create_signed_upload(
        self,
        *,
        folder: str,
        content_type: str,
        max_bytes: int,
        private: bool = False,
    ) -> SignedUpload:
        ext = _extension_for_content_type(content_type)
        clean_folder = folder.strip("/").replace("..", "")
        file_key = f"{clean_folder}/{uuid4().hex}{ext}"
        expires_at = int(time.time()) + 600  # 10-minute upload window

        payload_bytes = json.dumps(
            {
                "k": file_key,
                "ct": content_type,
                "m": max_bytes,
                "p": private,
                "e": expires_at,
            },
            separators=(",", ":"),
        ).encode("utf-8")
        encoded_payload = _b64url_encode(payload_bytes)
        sig = _hmac_hex(encoded_payload.encode("ascii"))
        token = f"{encoded_payload}.{sig}"

        upload_url = f"/api/v1/uploads/local/{token}"
        public_url = None if private else f"/api/v1/uploads/public/{file_key}"

        return SignedUpload(
            upload_url=upload_url,
            file_key=file_key,
            public_url=public_url,
            fields={},
        )

    def store_uploaded_bytes(
        self,
        *,
        token: str,
        declared_content_type: str | None,
        body: bytes,
    ) -> dict[str, str | None]:
        parts = token.split(".")
        if len(parts) != 2:
            raise ForbiddenError("Invalid upload signature.", code="INVALID_UPLOAD_TOKEN")
        encoded_payload, provided_sig = parts
        expected_sig = _hmac_hex(encoded_payload.encode("ascii"))
        if not hmac.compare_digest(provided_sig, expected_sig):
            raise ForbiddenError("Invalid upload signature.", code="INVALID_UPLOAD_TOKEN")

        try:
            meta = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
        except Exception as exc:
            raise ForbiddenError("Malformed upload token.") from exc

        if int(meta["e"]) < int(time.time()):
            raise ForbiddenError("Upload URL has expired.", code="UPLOAD_TOKEN_EXPIRED")

        expected_ct = str(meta["ct"])
        max_bytes = int(meta["m"])
        is_private = bool(meta["p"])
        file_key = str(meta["k"])

        if declared_content_type:
            normalized_ct = declared_content_type.split(";")[0].strip().lower()
            if normalized_ct != expected_ct:
                raise ValidationAppError(
                    f"Upload Content-Type '{normalized_ct}' does not match '{expected_ct}'.",
                    code="UPLOAD_REJECTED",
                )

        if len(body) == 0:
            raise ValidationAppError("Uploaded file cannot be empty.", code="UPLOAD_REJECTED")
        if len(body) > max_bytes:
            raise ValidationAppError(
                f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                code="UPLOAD_REJECTED",
            )

        verify_magic_bytes(expected_ct, body)
        clean_body = (
            strip_image_exif(expected_ct, body) if expected_ct in IMAGE_CONTENT_TYPES else body
        )

        bucket = "private" if is_private else "public"
        dest = self._resolve_safe_path(bucket, file_key)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(clean_body)

        public_url = None if is_private else f"/api/v1/uploads/public/{file_key}"
        return {"file_key": file_key, "public_url": public_url, "content_type": expected_ct}

    def read_public_file(self, file_key: str) -> tuple[bytes, str]:
        target = self._resolve_safe_path("public", file_key)
        if not target.is_file():
            raise NotFoundError("File not found.")
        return target.read_bytes(), _content_type_from_suffix(target.suffix)

    def create_signed_read_url(self, *, file_key: str, expires_seconds: int = 300) -> str:
        expires_at = int(time.time()) + expires_seconds
        message = f"{file_key}:{expires_at}".encode()
        sig = _hmac_hex(message)
        return f"/api/v1/uploads/private/{file_key}?expires={expires_at}&sig={sig}"

    def verify_private_read_signature(self, *, file_key: str, expires: int, sig: str) -> None:
        if expires < int(time.time()):
            raise ForbiddenError("Signed document link has expired.", code="SIGNED_URL_EXPIRED")
        expected_sig = _hmac_hex(f"{file_key}:{expires}".encode())
        if not hmac.compare_digest(sig, expected_sig):
            raise ForbiddenError("Invalid signed document URL.", code="INVALID_SIGNATURE")

    def read_private_file_by_key(self, *, file_key: str) -> tuple[bytes, str]:
        target = self._resolve_safe_path("private", file_key)
        if not target.is_file():
            raise NotFoundError("Document not found.")
        return target.read_bytes(), _content_type_from_suffix(target.suffix)

    def read_private_file(self, *, file_key: str, expires: int, sig: str) -> tuple[bytes, str]:
        self.verify_private_read_signature(file_key=file_key, expires=expires, sig=sig)
        return self.read_private_file_by_key(file_key=file_key)


def _content_type_from_suffix(suffix: str) -> str:
    lowered = suffix.lower()
    if lowered in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if lowered == ".png":
        return "image/png"
    if lowered == ".webp":
        return "image/webp"
    if lowered == ".pdf":
        return "application/pdf"
    return "application/octet-stream"


local_storage = LocalStorageAdapter()

"""Authenticated symmetric encryption at rest for sensitive JSON fields (`payout_info`).

Encrypts payloads with AES-256-GCM (`cryptography` `AESGCM`) using `ENCRYPTION_KEY`
(falling back to `SECRET_KEY` in local/test environments when unset).
"""

import base64
import binascii
import json
import secrets
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.core.config import get_settings
from app.core.exceptions import ValidationAppError

_V2_PREFIX = "v2"
_V2_AAD = b"enku_made:v2"


def _active_master_material() -> str:
    cfg = get_settings()
    return cfg.encryption_key.strip() or cfg.secret_key


def _derive_v2_key(master_secret: str) -> bytes:
    cleaned = master_secret.strip()
    try:
        decoded = base64.urlsafe_b64decode(cleaned.encode("ascii"))
        if len(decoded) == 32 and (
            base64.urlsafe_b64encode(decoded).decode("ascii") == cleaned
            or base64.b64encode(decoded).decode("ascii") == cleaned
        ):
            return decoded
    except (ValueError, UnicodeEncodeError):
        pass

    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"enku_made:v2:aesgcm",
        info=b"payout_info",
    )
    return hkdf.derive(cleaned.encode("utf-8"))


def encrypt_sensitive_dict(payload: dict[str, Any]) -> dict[str, str]:
    """Encrypt a JSON-serialisable dictionary with AES-256-GCM (`v2`)."""
    raw_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    nonce = secrets.token_bytes(12)
    key = _derive_v2_key(_active_master_material())
    ciphertext_and_tag = AESGCM(key).encrypt(nonce, raw_bytes, _V2_AAD)
    token = ".".join(
        [
            _V2_PREFIX,
            base64.urlsafe_b64encode(nonce).decode("ascii"),
            base64.urlsafe_b64encode(ciphertext_and_tag).decode("ascii"),
        ]
    )
    return {"ciphertext": token}


def decrypt_sensitive_dict(stored: dict[str, Any] | None) -> dict[str, Any] | None:
    """Decrypt a `v2` AES-256-GCM encrypted payload."""
    if not stored:
        return None
    token = stored.get("ciphertext")
    if not isinstance(token, str):
        return None

    parts = token.split(".")
    version = parts[0] if parts else ""
    if version != _V2_PREFIX or len(parts) != 3:
        raise ValidationAppError("Corrupted encrypted payload.")

    try:
        nonce = base64.urlsafe_b64decode(parts[1].encode("ascii"))
        ciphertext_and_tag = base64.urlsafe_b64decode(parts[2].encode("ascii"))
    except (ValueError, binascii.Error) as exc:
        raise ValidationAppError("Corrupted encrypted payload.") from exc

    if len(nonce) != 12 or len(ciphertext_and_tag) < 16:
        raise ValidationAppError("Corrupted encrypted payload.")

    key = _derive_v2_key(_active_master_material())
    try:
        plaintext = AESGCM(key).decrypt(nonce, ciphertext_and_tag, _V2_AAD)
    except InvalidTag as exc:
        raise ValidationAppError("Encrypted payload integrity verification failed.") from exc

    decoded: dict[str, Any] = json.loads(plaintext.decode("utf-8"))
    return decoded

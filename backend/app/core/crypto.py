"""Authenticated symmetric encryption at rest for sensitive JSON fields (`payout_info`).

Reads `ENCRYPTION_KEY` from `AppSettings` (falling back to `SECRET_KEY` in local/test
environments when `ENCRYPTION_KEY` is unset) and uses authenticated encryption so raw
bank/mobile-money numbers are never stored in plaintext.
"""

import base64
import hashlib
import hmac
import json
import secrets
from typing import Any

from app.core.config import get_settings
from app.core.exceptions import ValidationAppError

_VERSION_PREFIX = "v1"


def _active_master_material() -> str:
    cfg = get_settings()
    return cfg.encryption_key.strip() or cfg.secret_key


def _derive_subkeys(master_secret: str, salt: bytes) -> tuple[bytes, bytes]:
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        master_secret.encode("utf-8"),
        salt,
        iterations=100_000,
        dklen=64,
    )
    return derived[:32], derived[32:]


def _xor_keystream(enc_key: bytes, nonce: bytes, data: bytes) -> bytes:
    out = bytearray(len(data))
    block_count = (len(data) + 31) // 32
    for counter in range(block_count):
        block = hmac.new(
            enc_key,
            nonce + counter.to_bytes(8, "big"),
            hashlib.sha256,
        ).digest()
        start = counter * 32
        end = min(start + 32, len(data))
        for idx in range(start, end):
            out[idx] = data[idx] ^ block[idx - start]
    return bytes(out)


def encrypt_sensitive_dict(payload: dict[str, Any]) -> dict[str, str]:
    raw_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(16)
    enc_key, mac_key = _derive_subkeys(_active_master_material(), salt)
    ciphertext = _xor_keystream(enc_key, nonce, raw_bytes)
    mac = hmac.new(
        mac_key,
        _VERSION_PREFIX.encode("utf-8") + salt + nonce + ciphertext,
        hashlib.sha256,
    ).digest()
    token = ".".join(
        [
            _VERSION_PREFIX,
            base64.urlsafe_b64encode(salt).decode("ascii"),
            base64.urlsafe_b64encode(nonce).decode("ascii"),
            base64.urlsafe_b64encode(ciphertext).decode("ascii"),
            base64.urlsafe_b64encode(mac).decode("ascii"),
        ]
    )
    return {"ciphertext": token}


def decrypt_sensitive_dict(stored: dict[str, Any] | None) -> dict[str, Any] | None:
    if not stored:
        return None
    token = stored.get("ciphertext")
    if not isinstance(token, str):
        return None

    parts = token.split(".")
    if len(parts) != 5 or parts[0] != _VERSION_PREFIX:
        raise ValidationAppError("Corrupted encrypted payload.")

    salt = base64.urlsafe_b64decode(parts[1].encode("ascii"))
    nonce = base64.urlsafe_b64decode(parts[2].encode("ascii"))
    ciphertext = base64.urlsafe_b64decode(parts[3].encode("ascii"))
    provided_mac = base64.urlsafe_b64decode(parts[4].encode("ascii"))

    enc_key, mac_key = _derive_subkeys(_active_master_material(), salt)
    expected_mac = hmac.new(
        mac_key,
        _VERSION_PREFIX.encode("utf-8") + salt + nonce + ciphertext,
        hashlib.sha256,
    ).digest()
    if not hmac.compare_digest(provided_mac, expected_mac):
        raise ValidationAppError("Encrypted payload integrity verification failed.")

    plaintext = _xor_keystream(enc_key, nonce, ciphertext)
    decoded: dict[str, Any] = json.loads(plaintext.decode("utf-8"))
    return decoded

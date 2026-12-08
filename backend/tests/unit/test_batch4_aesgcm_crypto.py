"""Fail-before / pass-after tests for Batch 4 AES-GCM encryption & v1 read fallback."""

import base64
import hashlib
import hmac
import json
import secrets
from collections.abc import Mapping

import pytest

from app.core.config import get_settings
from app.core.crypto import decrypt_sensitive_dict, encrypt_sensitive_dict
from app.core.exceptions import ValidationAppError


def _make_legacy_v1_stored(payload: Mapping[str, object]) -> dict[str, str]:
    """Generate a legacy v1 XOR+HMAC payload matching pre-Batch-4 crypto format."""
    cfg = get_settings()
    master = cfg.encryption_key.strip() or cfg.secret_key
    raw_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac(
        "sha256", master.encode("utf-8"), salt, iterations=100_000, dklen=64
    )
    enc_key, mac_key = derived[:32], derived[32:]
    out = bytearray(len(raw_bytes))
    for counter in range((len(raw_bytes) + 31) // 32):
        block = hmac.new(enc_key, nonce + counter.to_bytes(8, "big"), hashlib.sha256).digest()
        start = counter * 32
        end = min(start + 32, len(raw_bytes))
        for idx in range(start, end):
            out[idx] = raw_bytes[idx] ^ block[idx - start]
    ct = bytes(out)
    mac = hmac.new(mac_key, b"v1" + salt + nonce + ct, hashlib.sha256).digest()
    token = ".".join(
        [
            "v1",
            base64.urlsafe_b64encode(salt).decode("ascii"),
            base64.urlsafe_b64encode(nonce).decode("ascii"),
            base64.urlsafe_b64encode(ct).decode("ascii"),
            base64.urlsafe_b64encode(mac).decode("ascii"),
        ]
    )
    return {"ciphertext": token}


def test_encrypt_uses_v2_aesgcm_and_round_trips() -> None:
    """Critical #4: encrypt_sensitive_dict must emit v2 AES-GCM payloads with 12-byte nonces."""
    sample = {"accounts": [{"accountNumber": "100012345678", "method": "BANK_TRANSFER"}]}
    encrypted = encrypt_sensitive_dict(sample)
    token = encrypted["ciphertext"]
    parts = token.split(".")
    assert parts[0] == "v2"
    assert len(parts) == 3
    nonce = base64.urlsafe_b64decode(parts[1].encode("ascii"))
    ct_and_tag = base64.urlsafe_b64decode(parts[2].encode("ascii"))
    assert len(nonce) == 12
    assert len(ct_and_tag) > 16  # includes 16-byte GCM authentication tag

    decrypted = decrypt_sensitive_dict(encrypted)
    assert decrypted == sample


def test_v2_aesgcm_tampering_raises_validation_error() -> None:
    """Tampering with v2 ciphertext/tag must fail GCM authentication."""
    encrypted = encrypt_sensitive_dict({"secret": "cbe-998877"})
    parts = encrypted["ciphertext"].split(".")
    assert parts[0] == "v2"
    raw_ct = bytearray(base64.urlsafe_b64decode(parts[2].encode("ascii")))
    raw_ct[0] ^= 0xFF
    tampered = ".".join(
        [parts[0], parts[1], base64.urlsafe_b64encode(bytes(raw_ct)).decode("ascii")]
    )
    with pytest.raises(ValidationAppError):
        decrypt_sensitive_dict({"ciphertext": tampered})


def test_legacy_v1_payload_is_rejected() -> None:
    """Owner dropped legacy v1 XOR+HMAC support; v1 payloads must raise ValidationAppError."""
    legacy_payload = {"accounts": [{"accountNumber": "0911223344", "method": "TELEBIRR"}]}
    v1_stored = _make_legacy_v1_stored(legacy_payload)
    assert v1_stored["ciphertext"].startswith("v1.")
    with pytest.raises(ValidationAppError):
        decrypt_sensitive_dict(v1_stored)


def test_base64_32_byte_encryption_key_is_supported(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify documented base64 32-byte ENCRYPTION_KEY works cleanly with AES-GCM v2."""
    raw_b64_key = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii")
    monkeypatch.setenv("ENCRYPTION_KEY", raw_b64_key)
    get_settings.cache_clear()
    try:
        payload = {"accounts": [{"accountNumber": "100055443322", "method": "BANK_TRANSFER"}]}
        encrypted = encrypt_sensitive_dict(payload)
        assert encrypted["ciphertext"].startswith("v2.")
        assert decrypt_sensitive_dict(encrypted) == payload
    finally:
        get_settings.cache_clear()

import hashlib
import re
import unicodedata


def slugify(value: str, fallback_prefix: str = "item") -> str:
    normalized = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", normalized).strip("-").lower()
    if cleaned:
        return cleaned
    # Deterministic short suffix for pure Ethiopic-script names (`BUSINESS_RULES.md` §17)
    raw = value.strip()
    if raw:
        digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:6]
        return f"{fallback_prefix}-{digest}"
    return fallback_prefix

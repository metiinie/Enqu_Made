"""Ethiopian phone number normalisation to E.164 (`BUSINESS_RULES.md` §15).

Accepts local (`0911223344`, `0711223344`, `911223344`) and international
(`+251911223344`, `+251711223344`, `251911223344`) formats and normalises them
to `+2519XXXXXXXX` or `+2517XXXXXXXX`.
"""

import re

from app.core.exceptions import ValidationAppError

_ETHIOPIAN_E164_RE = re.compile(r"^\+251[79]\d{8}$")
_GENERIC_E164_RE = re.compile(r"^\+[1-9]\d{6,14}$")


def normalize_phone(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = re.sub(r"[\s\-().]", "", raw.strip())
    if not cleaned:
        return None

    if cleaned.startswith("00"):
        cleaned = "+" + cleaned[2:]

    if cleaned.startswith("0") and len(cleaned) == 10 and cleaned[1] in {"7", "9"}:
        cleaned = "+251" + cleaned[1:]
    elif len(cleaned) == 9 and cleaned[0] in {"7", "9"} and cleaned.isdigit():
        cleaned = "+251" + cleaned
    elif cleaned.startswith("251") and len(cleaned) == 12 and cleaned[3] in {"7", "9"}:
        cleaned = "+" + cleaned

    if cleaned.startswith("+251"):
        if not _ETHIOPIAN_E164_RE.match(cleaned):
            raise ValidationAppError(
                "Enter a valid Ethiopian mobile number (for example 0911223344 or +251911223344)."
            )
        return cleaned

    if _GENERIC_E164_RE.match(cleaned):
        return cleaned

    raise ValidationAppError(
        "Enter a valid phone number (for example 0911223344 or +251911223344)."
    )

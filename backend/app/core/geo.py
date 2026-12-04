"""Canonical Ethiopian city registry (`docs/ARCHITECTURE.md` §2 & `BUSINESS_RULES.md` §6).

Provides deterministic matching between `Address.city`, `SellerProfile.city`, and
`DeliveryZone.cities` whether callers supply a canonical slug (`addis-ababa`) or
English display name (`Addis Ababa`).
"""

import re
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class CityInfo:
    slug: str
    name_en: str
    name_am: str
    region: str


CANONICAL_CITIES: tuple[CityInfo, ...] = (
    CityInfo("addis-ababa", "Addis Ababa", "አዲስ አበባ", "Addis Ababa"),
    CityInfo("adama", "Adama", "አዳማ", "Oromia"),
    CityInfo("bahir-dar", "Bahir Dar", "ባሕር ዳር", "Amhara"),
    CityInfo("dire-dawa", "Dire Dawa", "ድሬዳዋ", "Dire Dawa"),
    CityInfo("gondar", "Gondar", "ጎንደር", "Amhara"),
    CityInfo("hawassa", "Hawassa", "ሐዋሳ", "Sidama"),
    CityInfo("mekelle", "Mekelle", "መቐለ", "Tigray"),
    CityInfo("jimma", "Jimma", "ጅማ", "Oromia"),
    CityInfo("axum", "Axum", "አክሱም", "Tigray"),
    CityInfo("lalibela", "Lalibela", "ላሊበላ", "Amhara"),
    CityInfo("harar", "Harar", "ሐረር", "Harari"),
    CityInfo("dessie", "Dessie", "ደሴ", "Amhara"),
    CityInfo("arba-minch", "Arba Minch", "አርባ ምንጭ", "South Ethiopia"),
    CityInfo("debre-birhan", "Debre Birhan", "ደብረ ብርሃን", "Amhara"),
    CityInfo("bishoftu", "Bishoftu", "ቢሾፍቱ", "Oromia"),
    CityInfo("shashamane", "Shashamane", "ሻሸመኔ", "Oromia"),
)

_BY_SLUG: dict[str, CityInfo] = {c.slug: c for c in CANONICAL_CITIES}
_BY_NAME_LOWER: dict[str, CityInfo] = {c.name_en.lower(): c for c in CANONICAL_CITIES}
_BY_AMHARIC: dict[str, CityInfo] = {c.name_am: c for c in CANONICAL_CITIES}


def _slug_candidate(raw: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", raw.strip().lower()).strip("-")


def find_canonical_city(raw: str) -> CityInfo | None:
    cleaned = raw.strip()
    if not cleaned:
        return None
    if cleaned in _BY_AMHARIC:
        return _BY_AMHARIC[cleaned]
    lower = cleaned.lower()
    if lower in _BY_SLUG:
        return _BY_SLUG[lower]
    if lower in _BY_NAME_LOWER:
        return _BY_NAME_LOWER[lower]
    cand = _slug_candidate(cleaned)
    return _BY_SLUG.get(cand)


def normalize_city_key(raw: str) -> str:
    """Return canonical slug if known, or normalised slug token for matching."""
    found = find_canonical_city(raw)
    if found is not None:
        return found.slug
    return _slug_candidate(raw) or raw.strip().lower()


def display_city_name(raw: str) -> str:
    """Return canonical English display name if in registry, else trimmed input."""
    found = find_canonical_city(raw)
    if found is not None:
        return found.name_en
    return raw.strip()

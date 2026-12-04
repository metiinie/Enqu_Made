import pytest

from app.auth.guards import assert_owns
from app.core.errors import NotFoundError, ValidationAppError
from app.core.geo import display_city_name, find_canonical_city, normalize_city_key
from app.core.phone import normalize_phone
from app.core.security import generate_token, hash_password, hash_token, verify_password
from app.core.slug import slugify


def test_slugify_normalizes_titles_and_ethiopic_fallback() -> None:
    assert slugify("Handwoven Shemma Scarf!") == "handwoven-shemma-scarf"
    assert slugify("   Addis Pottery #12   ") == "addis-pottery-12"
    assert slugify("!!!") == "item-e84c53"

    # Ethiopic-only title falls back deterministically to <prefix>-<6hex> (`BUSINESS_RULES.md` §17)
    ethiopic_slug = slugify("ሸማ ጥበብ", fallback_prefix="product")
    assert ethiopic_slug.startswith("product-")
    assert len(ethiopic_slug) == len("product-") + 6
    assert slugify("ሸማ ጥበብ", fallback_prefix="product") == ethiopic_slug


def test_assert_owns_allows_owner_and_returns_404_not_found_on_cross_tenant() -> None:
    assert_owns("seller-1", "seller-1", "product")
    with pytest.raises(NotFoundError):
        assert_owns("seller-1", "seller-2", "product")


def test_phone_and_city_normalization() -> None:
    assert normalize_phone("0911223344") == "+251911223344"
    assert normalize_phone("+251 911 223 344") == "+251911223344"
    assert normalize_phone("0712345678") == "+251712345678"
    with pytest.raises(ValidationAppError):
        normalize_phone("12345")

    city = find_canonical_city("አዲስ አበባ")
    assert city is not None
    assert city.slug == "addis-ababa"
    assert normalize_city_key("Addis Ababa") == "addis-ababa"
    assert display_city_name("addis-ababa") == "Addis Ababa"


def test_argon2id_password_and_token_hashing() -> None:
    hashed = hash_password("StrongPass!2026")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPass!2026", hashed) is True
    assert verify_password("wrong-password", hashed) is False

    token = generate_token()
    assert len(token) >= 32
    assert hash_token(token) == hash_token(token)
    assert hash_token(token) != token

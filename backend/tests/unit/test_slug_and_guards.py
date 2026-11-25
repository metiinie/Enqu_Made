import pytest

from app.auth.guards import assert_owns
from app.core.errors import ForbiddenError
from app.core.security import generate_token, hash_password, hash_token, verify_password
from app.core.slug import slugify


def test_slugify_normalizes_titles() -> None:
    assert slugify("Handwoven Shemma Scarf!") == "handwoven-shemma-scarf"
    assert slugify("   Addis Pottery #12   ") == "addis-pottery-12"
    assert slugify("!!!") == "item"


def test_assert_owns_allows_owner_and_blocks_others() -> None:
    assert_owns("seller-1", "seller-1", "product")
    with pytest.raises(ForbiddenError):
        assert_owns("seller-1", "seller-2", "product")


def test_argon2id_password_and_token_hashing() -> None:
    hashed = hash_password("StrongPass!2026")
    assert hashed.startswith("$argon2id$")
    assert verify_password("StrongPass!2026", hashed) is True
    assert verify_password("wrong-password", hashed) is False

    token = generate_token()
    assert len(token) >= 32
    assert hash_token(token) == hash_token(token)
    assert hash_token(token) != token

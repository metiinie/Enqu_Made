"""Regression tests for Batch 1 real-PostgreSQL integration enforcement (Critical #6)."""

import pytest

from tests.integration import test_db_constraints


def test_require_postgres_raises_instead_of_skipping_when_required(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When REQUIRE_POSTGRES_TESTS=1, an unreachable DB must fail rather than silently skip."""
    monkeypatch.setenv("REQUIRE_POSTGRES_TESTS", "1")
    with pytest.raises(RuntimeError, match="PostgreSQL"):
        test_db_constraints.ensure_migrated_postgres_or_skip(db_ready=False)


def test_require_postgres_skips_when_not_required(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """When REQUIRE_POSTGRES_TESTS is unset, an unreachable DB skips cleanly."""
    monkeypatch.delenv("REQUIRE_POSTGRES_TESTS", raising=False)
    with pytest.raises(pytest.skip.Exception):
        test_db_constraints.ensure_migrated_postgres_or_skip(db_ready=False)

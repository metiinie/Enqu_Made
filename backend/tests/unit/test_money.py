import pytest

from app.core.money import (
    CURRENCY,
    add_minor,
    apply_bps,
    ensure_minor_int,
    ensure_non_negative_minor,
    etb,
    multiply_minor,
)


def test_currency_is_etb() -> None:
    assert CURRENCY == "ETB"


def test_etb_formatting_omits_zero_decimals() -> None:
    assert etb(0) == "ETB 0"
    assert etb(125_000) == "ETB 1,250"
    assert etb(10_000_000) == "ETB 100,000"


def test_etb_formatting_keeps_nonzero_santim() -> None:
    assert etb(50) == "ETB 0.50"
    assert etb(125_005) == "ETB 1,250.05"
    assert etb(125_050) == "ETB 1,250.50"


def test_etb_formatting_negative_values() -> None:
    assert etb(-125_000) == "-ETB 1,250"
    assert etb(-50) == "-ETB 0.50"


def test_rejects_floats_and_booleans() -> None:
    with pytest.raises(TypeError):
        ensure_minor_int(12.50)  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        ensure_minor_int(True)
    with pytest.raises(TypeError):
        etb(100.0)  # type: ignore[arg-type]


def test_arithmetic_helpers() -> None:
    assert add_minor(10_000, 25_050, 50) == 35_100
    assert multiply_minor(45_000, 3) == 135_000
    assert apply_bps(100_000, 1_000) == 10_000  # 10%
    assert apply_bps(10_001, 500) == 500  # 5% half-up


def test_non_negative_validation() -> None:
    assert ensure_non_negative_minor(0) == 0
    with pytest.raises(ValueError):
        ensure_non_negative_minor(-1)

"""Money helpers for Enku Made (`docs/BUSINESS_RULES.md` §1 & §5).

All monetary values are stored and computed strictly as integer santim
(1 ETB = 100 santim). Floats are never accepted.
"""

from typing import Final

CURRENCY: Final[str] = "ETB"
MINOR_PER_MAJOR: Final[int] = 100


def ensure_minor_int(value: int, field_name: str = "amount_minor") -> int:
    """Validate that a monetary value is a strict Python int (not bool or float)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError(
            f"{field_name} must be an integer number of santim, got {type(value).__name__}"
        )
    return value


def ensure_non_negative_minor(value: int, field_name: str = "amount_minor") -> int:
    """Validate that a monetary value is a non-negative integer number of santim."""
    checked = ensure_minor_int(value, field_name)
    if checked < 0:
        raise ValueError(f"{field_name} cannot be negative")
    return checked


def ensure_positive_minor(value: int, field_name: str = "amount_minor") -> int:
    """Validate that a monetary value is a strictly positive integer number of santim."""
    checked = ensure_minor_int(value, field_name)
    if checked <= 0:
        raise ValueError(f"{field_name} must be greater than zero")
    return checked


def add_minor(*amounts: int) -> int:
    total = 0
    for amount in amounts:
        total += ensure_minor_int(amount)
    return total


def multiply_minor(unit_price_minor: int, quantity: int) -> int:
    unit = ensure_non_negative_minor(unit_price_minor, "unit_price_minor")
    if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 0:
        raise ValueError("quantity must be a non-negative integer")
    return unit * quantity


def apply_bps(amount_minor: int, bps: int) -> int:
    """Compute basis-points fee using integer half-up rounding (1000 bps = 10%)."""
    amount = ensure_non_negative_minor(amount_minor, "amount_minor")
    if isinstance(bps, bool) or not isinstance(bps, int) or bps < 0:
        raise ValueError("bps must be a non-negative integer")
    return (amount * bps + 5_000) // 10_000


def compute_commission_minor(base_price_minor: int, commission_bps: int | None) -> int:
    """Compute buyer-added listing commission in integer santim for a product base price."""
    base = ensure_non_negative_minor(base_price_minor, "base_price_minor")
    if commission_bps is None or commission_bps <= 0:
        return 0
    return apply_bps(base, commission_bps)


def compute_listing_price_minor(base_price_minor: int, commission_bps: int | None) -> int:
    """Return customer-facing listing price (seller base price + commission markup)."""
    base = ensure_non_negative_minor(base_price_minor, "base_price_minor")
    return add_minor(base, compute_commission_minor(base, commission_bps))


def round_half_up_ratio(numerator: int, denominator: int) -> int:
    """Compute `round_half_up(numerator / denominator)` for non-negative integers."""
    ensure_non_negative_minor(numerator, "numerator")
    ensure_positive_minor(denominator, "denominator")
    return (numerator * 2 + denominator) // (2 * denominator)


def etb(amount_minor: int) -> str:
    """Format integer santim as 'ETB 1,250' (omitting decimals when zero)."""
    checked = ensure_minor_int(amount_minor)
    sign = "-" if checked < 0 else ""
    abs_minor = abs(checked)
    major, minor = divmod(abs_minor, MINOR_PER_MAJOR)
    if minor == 0:
        return f"{sign}{CURRENCY} {major:,}"
    return f"{sign}{CURRENCY} {major:,}.{minor:02d}"

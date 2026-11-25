from datetime import UTC, datetime

import pytest

from app.core.dates import (
    EAT_TZ,
    EPOCH_UTC,
    all_time_bounds,
    month_bounds_eat,
    to_eat,
    week_bounds_eat,
)


def test_week_boundary_around_midnight_eat_monday_start() -> None:
    # 2026-03-01 20:59:59 UTC == 2026-03-01 23:59:59 EAT (Sunday end of week)
    sunday_before_midnight = datetime(2026, 3, 1, 20, 59, 59, tzinfo=UTC)
    # 2026-03-01 21:00:00 UTC == 2026-03-02 00:00:00 EAT (Monday start of new week)
    monday_midnight = datetime(2026, 3, 1, 21, 0, 0, tzinfo=UTC)

    prev_week = week_bounds_eat(sunday_before_midnight, week_starts_on="MON")
    next_week = week_bounds_eat(monday_midnight, week_starts_on="MON")

    assert prev_week.start_eat == datetime(2026, 2, 23, 0, 0, 0, tzinfo=EAT_TZ)
    assert prev_week.start_utc == datetime(2026, 2, 22, 21, 0, 0, tzinfo=UTC)
    assert prev_week.next_start_utc == datetime(2026, 3, 1, 21, 0, 0, tzinfo=UTC)

    assert next_week.start_eat == datetime(2026, 3, 2, 0, 0, 0, tzinfo=EAT_TZ)
    assert next_week.start_utc == datetime(2026, 3, 1, 21, 0, 0, tzinfo=UTC)
    assert prev_week.next_start_utc == next_week.start_utc


def test_week_boundary_sunday_start() -> None:
    # 2026-03-01 is a Sunday in EAT
    sunday_noon_eat = datetime(2026, 3, 1, 12, 0, 0, tzinfo=EAT_TZ)
    bounds = week_bounds_eat(sunday_noon_eat, week_starts_on="SUN")
    assert bounds.start_eat == datetime(2026, 3, 1, 0, 0, 0, tzinfo=EAT_TZ)
    assert bounds.start_utc == datetime(2026, 2, 28, 21, 0, 0, tzinfo=UTC)
    assert bounds.next_start_utc == datetime(2026, 3, 7, 21, 0, 0, tzinfo=UTC)


def test_month_boundary_around_midnight_eat_and_leap_year() -> None:
    # 2024 is a leap year: Feb 29 23:59:59 EAT == Feb 29 20:59:59 UTC
    feb_end_utc = datetime(2024, 2, 29, 20, 59, 59, tzinfo=UTC)
    mar_start_utc = datetime(2024, 2, 29, 21, 0, 0, tzinfo=UTC)

    feb_bounds = month_bounds_eat(feb_end_utc)
    mar_bounds = month_bounds_eat(mar_start_utc)

    assert feb_bounds.start_eat == datetime(2024, 2, 1, 0, 0, 0, tzinfo=EAT_TZ)
    assert feb_bounds.end_eat is not None
    assert feb_bounds.end_eat.day == 29
    assert feb_bounds.next_start_utc == mar_bounds.start_utc
    assert mar_bounds.start_eat == datetime(2024, 3, 1, 0, 0, 0, tzinfo=EAT_TZ)


def test_month_boundary_year_rollover_eat() -> None:
    # Dec 31 23:59:59 EAT == Dec 31 20:59:59 UTC
    dec_end_utc = datetime(2025, 12, 31, 20, 59, 59, tzinfo=UTC)
    jan_start_utc = datetime(2025, 12, 31, 21, 0, 0, tzinfo=UTC)

    dec_bounds = month_bounds_eat(dec_end_utc)
    jan_bounds = month_bounds_eat(jan_start_utc)

    assert dec_bounds.start_eat == datetime(2025, 12, 1, 0, 0, 0, tzinfo=EAT_TZ)
    assert dec_bounds.next_start_utc == jan_bounds.start_utc
    assert jan_bounds.start_eat == datetime(2026, 1, 1, 0, 0, 0, tzinfo=EAT_TZ)


def test_all_time_bounds_and_naive_datetime_rejected() -> None:
    bounds = all_time_bounds()
    assert bounds.start_utc == EPOCH_UTC
    assert bounds.end_utc is None
    assert bounds.next_start_utc is None

    with pytest.raises(ValueError):
        to_eat(datetime(2026, 1, 1, 0, 0, 0))

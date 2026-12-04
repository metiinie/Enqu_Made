"""Date and ranking-period boundary helpers in Africa/Addis_Ababa (EAT, UTC+3, no DST)."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from typing import Final, Literal
from zoneinfo import ZoneInfo

EAT_TZ_NAME: Final[str] = "Africa/Addis_Ababa"
EAT_TZ: Final[ZoneInfo] = ZoneInfo(EAT_TZ_NAME)
UTC_TZ: Final[timezone] = UTC
EPOCH_UTC: Final[datetime] = datetime(1970, 1, 1, 0, 0, 0, tzinfo=UTC_TZ)

WeekStart = Literal["MON", "SUN"]


@dataclass(frozen=True, slots=True)
class PeriodBounds:
    """Period boundaries in both UTC (for DB storage/queries) and EAT (for display).

    Use `start_utc <= ts < next_start_utc` for exact half-open SQL filtering, and
    `start_eat` / `end_eat` for inclusive UI display (00:00:00 through 23:59:59).
    """

    start_utc: datetime
    end_utc: datetime | None
    next_start_utc: datetime | None
    start_eat: datetime
    end_eat: datetime | None


def ensure_aware_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("Datetime must be timezone-aware")
    return dt.astimezone(UTC_TZ)


def coerce_utc(dt: datetime) -> datetime:
    """Normalise DB-loaded timestamps (aware on Postgres, naive UTC on SQLite) to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC_TZ)
    return dt.astimezone(UTC_TZ)


def now_utc() -> datetime:
    return datetime.now(UTC_TZ)


def to_eat(dt: datetime) -> datetime:
    return ensure_aware_utc(dt).astimezone(EAT_TZ)


def week_bounds_eat(reference: datetime, week_starts_on: WeekStart = "MON") -> PeriodBounds:
    """Return week boundaries containing `reference` in Africa/Addis_Ababa."""
    local = to_eat(reference)
    # Python weekday(): Monday=0 ... Sunday=6
    if week_starts_on == "MON":
        days_since_start = local.weekday()
    elif week_starts_on == "SUN":
        days_since_start = (local.weekday() + 1) % 7
    else:
        raise ValueError(f"Unsupported week_starts_on value: {week_starts_on}")

    start_eat = (local - timedelta(days=days_since_start)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    next_start_eat = start_eat + timedelta(days=7)
    end_eat = next_start_eat - timedelta(microseconds=1)
    return PeriodBounds(
        start_utc=start_eat.astimezone(UTC_TZ),
        end_utc=end_eat.astimezone(UTC_TZ),
        next_start_utc=next_start_eat.astimezone(UTC_TZ),
        start_eat=start_eat,
        end_eat=end_eat,
    )


def month_bounds_eat(reference: datetime) -> PeriodBounds:
    """Return Gregorian calendar month boundaries containing `reference` in Africa/Addis_Ababa."""
    local = to_eat(reference)
    start_eat = local.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    if start_eat.month == 12:
        next_start_eat = start_eat.replace(year=start_eat.year + 1, month=1, day=1)
    else:
        next_start_eat = start_eat.replace(month=start_eat.month + 1, day=1)
    end_eat = next_start_eat - timedelta(microseconds=1)
    return PeriodBounds(
        start_utc=start_eat.astimezone(UTC_TZ),
        end_utc=end_eat.astimezone(UTC_TZ),
        next_start_utc=next_start_eat.astimezone(UTC_TZ),
        start_eat=start_eat,
        end_eat=end_eat,
    )


def all_time_bounds() -> PeriodBounds:
    """Return canonical ALL_TIME period bounds (epoch UTC start, open end)."""
    return PeriodBounds(
        start_utc=EPOCH_UTC,
        end_utc=None,
        next_start_utc=None,
        start_eat=EPOCH_UTC.astimezone(EAT_TZ),
        end_eat=None,
    )

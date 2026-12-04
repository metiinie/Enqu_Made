"""Compatibility re-export for `app.core.ratelimit`."""

from app.core.ratelimit import check_db_rate_limit, rate_limit, reset_rate_limits

__all__ = ["check_db_rate_limit", "rate_limit", "reset_rate_limits"]

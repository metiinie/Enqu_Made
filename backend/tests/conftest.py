"""Global pytest defaults: enforce APP_ENV=test so test suites run in test mode."""

import os

from app.core.config import get_settings

os.environ.setdefault("APP_ENV", "test")
get_settings.cache_clear()

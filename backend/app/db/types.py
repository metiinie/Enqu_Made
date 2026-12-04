"""Cross-dialect column helpers keeping native PostgreSQL UUID/JSONB/ARRAY in production
while allowing fast SQLite execution in unit tests (`docs/DATA_MODEL.md` v2).
"""

from typing import Any
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.engine import Dialect
from sqlalchemy.types import TypeDecorator, TypeEngine

JsonVariant = sa.JSON().with_variant(JSONB(), "postgresql")

NIL_UUID = "00000000-0000-0000-0000-000000000000"


class UuidStr(TypeDecorator[str]):
    """Native PostgreSQL `UUID` column exposed as standard dashed UUID `str` in Python."""

    impl = sa.String(36)
    cache_ok = True

    def load_dialect_impl(self, dialect: Dialect) -> TypeEngine[Any]:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_UUID(as_uuid=False))
        return dialect.type_descriptor(sa.String(36))

    def process_bind_param(self, value: str | None, dialect: Dialect) -> str | None:
        if value is None:
            return None
        raw = str(value).strip()
        if dialect.name == "postgresql":
            try:
                return str(UUID(raw))
            except ValueError:
                return NIL_UUID
        return raw

    def process_result_value(self, value: Any, _dialect: Dialect) -> str | None:
        if value is None:
            return None
        return str(value)


class StringArray(TypeDecorator[list[str]]):
    impl = sa.JSON
    cache_ok = True

    def load_dialect_impl(self, dialect: Dialect) -> TypeEngine[Any]:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(ARRAY(sa.String(100)))
        return dialect.type_descriptor(sa.JSON())

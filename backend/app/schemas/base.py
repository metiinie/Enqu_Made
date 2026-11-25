from typing import Any

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class ErrorDetail(CamelModel):
    code: str
    message: str
    details: Any = None


class ErrorResponse(CamelModel):
    error: ErrorDetail


class HealthResponse(CamelModel):
    status: str
    database: str
    timezone: str

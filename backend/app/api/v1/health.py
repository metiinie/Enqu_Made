from fastapi import APIRouter, Response, status
from sqlalchemy import inspect, text

from app.core.dates import EAT_TZ_NAME
from app.db.session import engine
from app.schemas.base import HealthResponse

router = APIRouter(tags=["health"])
EXPECTED_ALEMBIC_HEAD = "0003_batch3_money_columns"


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    db_status = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_status = "unavailable"
    return HealthResponse(status="ok", database=db_status, timezone=EAT_TZ_NAME)


@router.get("/health/ready", response_model=HealthResponse)
def readiness_check(response: Response) -> HealthResponse:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            if inspect(conn).has_table("alembic_version"):
                current_rev = conn.execute(
                    text("SELECT version_num FROM alembic_version LIMIT 1")
                ).scalar_one_or_none()
                if current_rev != EXPECTED_ALEMBIC_HEAD:
                    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
                    return HealthResponse(
                        status="degraded",
                        database="migration_pending",
                        timezone=EAT_TZ_NAME,
                    )
        return HealthResponse(status="ready", database="ok", timezone=EAT_TZ_NAME)
    except Exception:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return HealthResponse(status="degraded", database="unavailable", timezone=EAT_TZ_NAME)

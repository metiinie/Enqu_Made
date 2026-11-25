from fastapi import APIRouter
from sqlalchemy import text

from app.core.dates import EAT_TZ_NAME
from app.db.session import engine
from app.schemas.base import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    db_status = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_status = "unavailable"
    return HealthResponse(status="ok", database=db_status, timezone=EAT_TZ_NAME)

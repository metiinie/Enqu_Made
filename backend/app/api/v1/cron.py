"""Protected `/api/v1/cron/*` endpoints (`X-Cron-Secret`, `API.md` §2 & `ARCHITECTURE.md` §11)."""

import hmac

from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.errors import ForbiddenError
from app.db.session import get_db
from app.jobs import (
    expire_reservations,
    expire_unaccepted,
    purge_sessions,
    rebuild_rankings,
    reconcile_payments,
    send_emails,
)
from app.schemas.base import CamelModel


def verify_cron_secret(x_cron_secret: str | None = Header(default=None)) -> None:
    expected = get_settings().cron_secret
    if not x_cron_secret or not hmac.compare_digest(x_cron_secret, expected):
        raise ForbiddenError("Invalid cron secret.", code="INVALID_CRON_SECRET")


router = APIRouter(
    prefix="/cron",
    tags=["cron"],
    dependencies=[Depends(verify_cron_secret)],
    include_in_schema=False,
)


class CronProcessedResponse(CamelModel):
    processed: int
    expired_orders: int = 0


class RebuildRankingsResponse(CamelModel):
    processed: int
    summaries_written: int
    badges_active: int


@router.post("/expire-reservations", response_model=CronProcessedResponse)
def run_expire_reservations(db: Session = Depends(get_db)) -> CronProcessedResponse:
    count = expire_reservations.run_job(db)
    return CronProcessedResponse(processed=count, expired_orders=count)


@router.post("/expire-unaccepted", response_model=CronProcessedResponse)
def run_expire_unaccepted(db: Session = Depends(get_db)) -> CronProcessedResponse:
    count = expire_unaccepted.run_job(db)
    return CronProcessedResponse(processed=count)


@router.post("/reconcile-payments", response_model=CronProcessedResponse)
def run_reconcile_payments(db: Session = Depends(get_db)) -> CronProcessedResponse:
    count = reconcile_payments.run_job(db)
    return CronProcessedResponse(processed=count)


@router.post("/send-emails", response_model=CronProcessedResponse)
def run_send_emails(db: Session = Depends(get_db)) -> CronProcessedResponse:
    count = send_emails.run_job(db)
    return CronProcessedResponse(processed=count)


@router.post("/rebuild-rankings", response_model=RebuildRankingsResponse)
def run_rebuild_rankings(db: Session = Depends(get_db)) -> RebuildRankingsResponse:
    stats = rebuild_rankings.run_job(db)
    return RebuildRankingsResponse(
        processed=stats["summariesWritten"],
        summaries_written=stats["summariesWritten"],
        badges_active=stats["badgesActive"],
    )


@router.post("/purge-sessions", response_model=CronProcessedResponse)
def run_purge_sessions(db: Session = Depends(get_db)) -> CronProcessedResponse:
    count = purge_sessions.run_job(db)
    return CronProcessedResponse(processed=count)

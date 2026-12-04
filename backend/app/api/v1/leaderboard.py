from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.cache import cached_public_read
from app.core.errors import ValidationAppError
from app.db.session import get_db
from app.models.enums import RankPeriod
from app.schemas.seller import PublicArtisanSummary
from app.schemas.trust import LeaderboardResponse
from app.services import homepage as homepage_service
from app.services import rankings as rankings_service
from app.services import sellers as sellers_service

router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])

_PERIOD_ALIASES: dict[str, RankPeriod] = {
    "WEEK": RankPeriod.WEEK,
    "MONTH": RankPeriod.MONTH,
    "ALL_TIME": RankPeriod.ALL_TIME,
    "ALLTIME": RankPeriod.ALL_TIME,
    "ALL-TIME": RankPeriod.ALL_TIME,
}


def _parse_rank_period(raw: str) -> RankPeriod:
    normalized = raw.strip().upper().replace(" ", "_")
    parsed = _PERIOD_ALIASES.get(normalized)
    if parsed is None:
        raise ValidationAppError(f"Unsupported leaderboard period '{raw}'.")
    return parsed


@router.get("", response_model=LeaderboardResponse)
def get_leaderboard(
    response: Response,
    period: str = Query(default="MONTH", max_length=24),
    category: str | None = Query(default=None, max_length=140),
    city: str | None = Query(default=None, max_length=100),
    region: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int | None = Query(default=None, alias="pageSize", ge=1, le=50),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
) -> LeaderboardResponse:
    rank_period = _parse_rank_period(period)
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"
    cache_key = (
        f"leaderboard:{rank_period.value}:{category or ''}:{city or ''}:"
        f"{region or ''}:{page}:{page_size}:{limit}"
    )
    return cached_public_read(
        db,
        cache_key,
        lambda: rankings_service.get_public_leaderboard(
            db,
            period=rank_period,
            category_slug=category,
            city=city,
            region=region,
            limit=limit,
            page=page,
            page_size=page_size,
        ),
    )


@router.get("/new-artisans", response_model=list[PublicArtisanSummary])
def get_leaderboard_new_artisans(
    response: Response,
    limit: int = Query(default=6, ge=1, le=24),
    db: Session = Depends(get_db),
) -> list[PublicArtisanSummary]:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"
    return cached_public_read(
        db,
        f"leaderboard:new-artisans:{limit}",
        lambda: sellers_service.build_public_artisan_summaries(
            db, homepage_service.list_new_artisans(db, limit=limit)
        ),
    )

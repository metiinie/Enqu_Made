from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.cache import cached_public_read
from app.db.session import get_db
from app.models.enums import RankPeriod
from app.schemas.seller import PublicArtisanSummary
from app.schemas.trust import LeaderboardResponse
from app.services import homepage as homepage_service
from app.services import rankings as rankings_service
from app.services import sellers as sellers_service

router = APIRouter(prefix="/leaderboard", tags=["leaderboard"])


@router.get("", response_model=LeaderboardResponse)
def get_leaderboard(
    response: Response,
    period: RankPeriod = Query(default=RankPeriod.MONTH),
    category: str | None = Query(default=None, max_length=140),
    city: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
) -> LeaderboardResponse:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"
    cache_key = f"leaderboard:{period.value}:{category or ''}:{city or ''}:{limit}"
    return cached_public_read(
        db,
        cache_key,
        lambda: rankings_service.get_public_leaderboard(
            db,
            period=period,
            category_slug=category,
            city=city,
            limit=limit,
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

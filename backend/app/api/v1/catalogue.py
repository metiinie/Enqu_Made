from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.cache import cached_public_read
from app.db.session import get_db
from app.models.enums import RankPeriod
from app.schemas.base import CamelModel
from app.schemas.catalogue import (
    CategoryResponse,
    ProductSortOption,
    PublicProductDetail,
    PublicProductListResponse,
    PublicProductSummary,
)
from app.schemas.seller import PublicArtisanSummary
from app.schemas.trust import LeaderboardEntryResponse
from app.services import catalogue as catalogue_service
from app.services import homepage as homepage_service
from app.services import products as products_service
from app.services import rankings as rankings_service
from app.services import sellers as sellers_service

router = APIRouter(tags=["catalogue"])


class BannerItemResponse(CamelModel):
    id: str
    payload: dict[str, Any]
    position: int


class HomepageFeedResponse(CamelModel):
    banners: list[BannerItemResponse]
    categories: list[CategoryResponse]
    featured_products: list[PublicProductSummary]
    new_arrivals: list[PublicProductSummary]
    best_selling_artisans: list[LeaderboardEntryResponse] = []
    featured_artisans: list[PublicArtisanSummary]
    new_artisans: list[PublicArtisanSummary]


@router.get("/homepage", response_model=HomepageFeedResponse)
def get_homepage(response: Response, db: Session = Depends(get_db)) -> HomepageFeedResponse:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"

    def _build() -> HomepageFeedResponse:
        feed = homepage_service.get_public_homepage_feed(db)
        featured_prods = feed["featured_products"]
        new_arrivals = feed["new_arrivals"]
        all_pids = list({p.id for p in [*featured_prods, *new_arrivals]})
        rating_map = products_service.get_product_rating_map(db, all_pids)
        commission_bps = products_service.get_commission_bps(db)

        best_board = rankings_service.get_public_leaderboard(db, period=RankPeriod.MONTH, limit=4)
        if not best_board.entries:
            best_board = rankings_service.get_public_leaderboard(
                db, period=RankPeriod.ALL_TIME, limit=4
            )

        return HomepageFeedResponse(
            banners=[BannerItemResponse.model_validate(b) for b in feed["banners"]],
            categories=[CategoryResponse.model_validate(c) for c in feed["categories"]],
            featured_products=[
                products_service.to_public_product_summary(
                    p, commission_bps=commission_bps, rating_stats=rating_map.get(p.id)
                )
                for p in featured_prods
            ],
            new_arrivals=[
                products_service.to_public_product_summary(
                    p, commission_bps=commission_bps, rating_stats=rating_map.get(p.id)
                )
                for p in new_arrivals
            ],
            best_selling_artisans=best_board.entries,
            featured_artisans=sellers_service.build_public_artisan_summaries(
                db, feed["featured_artisans"]
            ),
            new_artisans=sellers_service.build_public_artisan_summaries(db, feed["new_artisans"]),
        )

    return cached_public_read(db, "homepage:feed", _build)


@router.get("/categories", response_model=list[CategoryResponse])
def get_public_categories(
    response: Response, db: Session = Depends(get_db)
) -> list[CategoryResponse]:
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=120"
    return cached_public_read(
        db,
        "catalogue:categories",
        lambda: [
            CategoryResponse.model_validate(row)
            for row in catalogue_service.list_public_categories(db)
        ],
        ttl_seconds=30.0,
    )


@router.get("/catalogue/locations", response_model=list[str])
def get_catalogue_locations(response: Response, db: Session = Depends(get_db)) -> list[str]:
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=120"
    return cached_public_read(
        db,
        "catalogue:locations",
        lambda: products_service.list_available_seller_cities(db),
        ttl_seconds=30.0,
    )


@router.get("/products", response_model=PublicProductListResponse)
def list_public_products(
    response: Response,
    q: str | None = Query(default=None, max_length=120),
    category: str | None = Query(default=None, max_length=140),
    city: str | None = Query(default=None, max_length=100),
    region: str | None = Query(default=None, max_length=100),
    min_price_minor: int | None = Query(default=None, alias="minPriceMinor", ge=0),
    max_price_minor: int | None = Query(default=None, alias="maxPriceMinor", ge=0),
    min_price: int | None = Query(default=None, alias="minPrice", ge=0),
    max_price: int | None = Query(default=None, alias="maxPrice", ge=0),
    in_stock: bool | None = Query(default=None, alias="inStock"),
    sort: ProductSortOption = Query(default="newest"),
    page: int | None = Query(default=None, ge=1),
    page_size: int | None = Query(default=None, alias="pageSize", ge=1, le=50),
    limit: int = Query(default=24, ge=1, le=60),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> PublicProductListResponse:
    response.headers["Cache-Control"] = "public, max-age=10, stale-while-revalidate=30"
    eff_min = min_price_minor if min_price_minor is not None else min_price
    eff_max = max_price_minor if max_price_minor is not None else max_price
    eff_limit = page_size if page_size is not None else limit
    eff_offset = ((page - 1) * eff_limit) if page is not None else offset
    eff_page = page if page is not None else ((eff_offset // max(1, eff_limit)) + 1)
    cache_key = (
        f"products:list:{q or ''}:{category or ''}:{city or ''}:{region or ''}:"
        f"{eff_min}:{eff_max}:{in_stock}:{sort}:{eff_limit}:{eff_offset}"
    )

    def _load() -> PublicProductListResponse:
        rows, total = products_service.list_public_products(
            db,
            q=q,
            category_slug=category,
            city=city,
            region=region,
            min_price_minor=eff_min,
            max_price_minor=eff_max,
            in_stock=in_stock,
            sort=sort,
            limit=eff_limit,
            offset=eff_offset,
        )
        rating_map = products_service.get_product_rating_map(db, [r.id for r in rows])
        commission_bps = products_service.get_commission_bps(db)
        return PublicProductListResponse(
            items=[
                products_service.to_public_product_summary(
                    r, commission_bps=commission_bps, rating_stats=rating_map.get(r.id)
                )
                for r in rows
            ],
            total=total,
            limit=eff_limit,
            offset=eff_offset,
            page=eff_page,
            page_size=eff_limit,
        )

    return cached_public_read(db, cache_key, _load, ttl_seconds=10.0)


@router.get("/products/{slug}", response_model=PublicProductDetail)
def get_public_product(
    slug: str, response: Response, db: Session = Depends(get_db)
) -> PublicProductDetail:
    response.headers["Cache-Control"] = "public, max-age=10, stale-while-revalidate=30"
    return cached_public_read(
        db,
        f"products:detail:{slug}",
        lambda: products_service.to_public_product_detail(
            db, products_service.get_public_product_by_slug(db, slug)
        ),
        ttl_seconds=10.0,
    )

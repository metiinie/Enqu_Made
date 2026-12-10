from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.auth.csrf import verify_csrf
from app.auth.guards import get_optional_user
from app.core.cache import cached_public_read
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.user import User
from app.schemas.catalogue import (
    ProductSortOption,
    PublicProductListResponse,
    PublicProductSummary,
)
from app.schemas.seller import (
    EnquiryCreatedResponse,
    EnquiryCreateRequest,
    PublicArtisanSummary,
    PublicEnquiryCreateRequest,
)
from app.services import enquiries as enquiries_service
from app.services import products as products_service
from app.services import sellers as sellers_service

router = APIRouter(prefix="/artisans", tags=["artisans"])
enquiries_router = APIRouter(tags=["enquiries"])


class PublicArtisanDetailResponse(PublicArtisanSummary):
    products: list[PublicProductSummary]


@router.get("", response_model=list[PublicArtisanSummary])
def list_artisans(
    response: Response,
    q: str | None = Query(default=None, max_length=120),
    category: str | None = Query(default=None, max_length=140),
    city: str | None = Query(default=None, max_length=100),
    region: str | None = Query(default=None, max_length=100),
    page: int | None = Query(default=None, ge=1),
    page_size: int | None = Query(default=None, alias="pageSize", ge=1, le=50),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[PublicArtisanSummary]:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"
    eff_limit = page_size if page_size is not None else limit
    eff_offset = ((page - 1) * eff_limit) if page is not None else offset
    cache_key = (
        f"artisans:list:{q or ''}:{category or ''}:{city or ''}:"
        f"{region or ''}:{eff_limit}:{eff_offset}"
    )
    return cached_public_read(
        db,
        cache_key,
        lambda: sellers_service.list_public_artisans(
            db,
            q=q,
            category_slug=category,
            city=city,
            region=region,
            limit=eff_limit,
            offset=eff_offset,
        ),
    )


@router.get("/{slug}", response_model=PublicArtisanDetailResponse)
def get_artisan(
    slug: str, response: Response, db: Session = Depends(get_db)
) -> PublicArtisanDetailResponse:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"

    def _load() -> PublicArtisanDetailResponse:
        seller = sellers_service.get_public_artisan_by_slug(db, slug)
        summary = sellers_service.build_public_artisan_summaries(db, [seller])[0]
        published_products, _ = products_service.list_public_products(
            db, seller_id=seller.id, limit=48, offset=0
        )
        rating_map = products_service.get_product_rating_map(db, [p.id for p in published_products])
        commission_bps = products_service.get_commission_bps(db)
        return PublicArtisanDetailResponse(
            **summary.model_dump(),
            products=[
                products_service.to_public_product_summary(
                    p, commission_bps=commission_bps, rating_stats=rating_map.get(p.id)
                )
                for p in published_products
            ],
        )

    return cached_public_read(db, f"artisans:detail:{slug}", _load)


@router.get("/{slug}/products", response_model=PublicProductListResponse)
def list_artisan_products(
    slug: str,
    response: Response,
    sort: ProductSortOption = Query(default="newest"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, alias="pageSize", ge=1, le=50),
    db: Session = Depends(get_db),
) -> PublicProductListResponse:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"
    offset = (page - 1) * page_size

    def _load() -> PublicProductListResponse:
        seller = sellers_service.get_public_artisan_by_slug(db, slug)
        rows, total = products_service.list_public_products(
            db,
            seller_id=seller.id,
            sort=sort,
            limit=page_size,
            offset=offset,
        )
        rating_map = products_service.get_product_rating_map(db, [p.id for p in rows])
        commission_bps = products_service.get_commission_bps(db)
        return PublicProductListResponse(
            items=[
                products_service.to_public_product_summary(
                    p, commission_bps=commission_bps, rating_stats=rating_map.get(p.id)
                )
                for p in rows
            ],
            total=total,
            limit=page_size,
            offset=offset,
            page=page,
            page_size=page_size,
        )

    cache_key = f"artisans:products:{slug}:{sort}:{page}:{page_size}"
    return cached_public_read(db, cache_key, _load)


@router.post(
    "/{slug}/enquiries",
    response_model=EnquiryCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(
            rate_limit(
                "artisans.enquiry",
                limit=5,
                window_seconds=300,
                key_by_email=True,
                key_by_user=True,
            )
        )
    ],
)
def submit_artisan_enquiry(
    slug: str,
    payload: EnquiryCreateRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> EnquiryCreatedResponse:
    verify_csrf(request)
    created = enquiries_service.create_artisan_enquiry(
        db,
        seller_slug=slug,
        name=payload.name,
        email=payload.email,
        message=payload.message,
        product_id=payload.product_id,
        customer_id=user.id if user is not None else None,
    )
    return EnquiryCreatedResponse(
        id=created.id,
        status=created.status.value,
        created_at=created.created_at,
    )


@enquiries_router.post(
    "/enquiries",
    response_model=EnquiryCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(
            rate_limit(
                "artisans.enquiry",
                limit=5,
                window_seconds=300,
                key_by_email=True,
                key_by_user=True,
            )
        )
    ],
)
def submit_public_enquiry(
    payload: PublicEnquiryCreateRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> EnquiryCreatedResponse:
    verify_csrf(request)
    created = enquiries_service.create_artisan_enquiry(
        db,
        seller_slug=payload.seller_slug,
        seller_id=payload.seller_id,
        name=payload.name,
        email=payload.email,
        message=payload.message,
        product_id=payload.product_id,
        customer_id=user.id if user is not None else None,
    )
    return EnquiryCreatedResponse(
        id=created.id,
        status=created.status.value,
        created_at=created.created_at,
    )

from fastapi import APIRouter, Depends, Query, Request, Response, status
from sqlalchemy.orm import Session

from app.auth.guards import get_optional_user, verify_csrf_origin
from app.core.cache import cached_public_read
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.user import User
from app.schemas.catalogue import PublicProductSummary
from app.schemas.seller import (
    EnquiryCreatedResponse,
    EnquiryCreateRequest,
    PublicArtisanSummary,
)
from app.services import enquiries as enquiries_service
from app.services import products as products_service
from app.services import sellers as sellers_service

router = APIRouter(prefix="/artisans", tags=["artisans"])


class PublicArtisanDetailResponse(PublicArtisanSummary):
    products: list[PublicProductSummary]


@router.get("", response_model=list[PublicArtisanSummary])
def list_artisans(
    response: Response,
    q: str | None = Query(default=None, max_length=120),
    category: str | None = Query(default=None, max_length=140),
    city: str | None = Query(default=None, max_length=100),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> list[PublicArtisanSummary]:
    response.headers["Cache-Control"] = "public, max-age=15, stale-while-revalidate=60"
    cache_key = f"artisans:list:{q or ''}:{category or ''}:{city or ''}:{limit}:{offset}"
    return cached_public_read(
        db,
        cache_key,
        lambda: sellers_service.list_public_artisans(
            db, q=q, category_slug=category, city=city, limit=limit, offset=offset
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
        return PublicArtisanDetailResponse(
            **summary.model_dump(),
            products=[
                products_service.to_public_product_summary(p, rating_stats=rating_map.get(p.id))
                for p in published_products
            ],
        )

    return cached_public_read(db, f"artisans:detail:{slug}", _load)


@router.post(
    "/{slug}/enquiries",
    response_model=EnquiryCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("artisans.enquiry", limit=5, window_seconds=300))],
)
def submit_artisan_enquiry(
    slug: str,
    payload: EnquiryCreateRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> EnquiryCreatedResponse:
    verify_csrf_origin(request)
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

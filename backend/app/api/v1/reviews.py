from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.guards import require_user
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.user import User
from app.schemas.trust import (
    PublicReviewItemResponse,
    PublicReviewListResponse,
    ReviewCreateRequest,
    ReviewUpdateRequest,
)
from app.services import reviews as reviews_service

router = APIRouter(tags=["reviews"])


@router.post(
    "/reviews",
    response_model=PublicReviewItemResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit("reviews.create", limit=10, window_seconds=300, key_by_user=True))
    ],
)
def submit_review(
    payload: ReviewCreateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> PublicReviewItemResponse:
    return reviews_service.create_verified_review(db, user=user, data=payload)


@router.patch("/reviews/{review_id}", response_model=PublicReviewItemResponse)
def edit_review(
    review_id: str,
    payload: ReviewUpdateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> PublicReviewItemResponse:
    return reviews_service.update_buyer_review(
        db,
        review_id=review_id,
        user=user,
        data=payload,
    )


@router.get("/products/{slug}/reviews", response_model=PublicReviewListResponse)
def get_product_reviews(
    slug: str,
    response: Response,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, alias="pageSize", ge=1, le=50),
    db: Session = Depends(get_db),
) -> PublicReviewListResponse:
    response.headers["Cache-Control"] = "public, max-age=10, stale-while-revalidate=30"
    return reviews_service.list_public_reviews_for_product(db, slug, page=page, page_size=page_size)


@router.get("/artisans/{slug}/reviews", response_model=PublicReviewListResponse)
def get_artisan_reviews(
    slug: str,
    response: Response,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=24, alias="pageSize", ge=1, le=50),
    db: Session = Depends(get_db),
) -> PublicReviewListResponse:
    response.headers["Cache-Control"] = "public, max-age=10, stale-while-revalidate=30"
    return reviews_service.list_public_reviews_for_artisan(db, slug, page=page, page_size=page_size)

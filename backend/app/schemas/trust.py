"""Pydantic v2 camelCase schemas for Phase 6: reviews, leaderboard, badges, and seller score."""

from datetime import datetime
from typing import Any, Literal

from pydantic import Field, StrictInt

from app.models.enums import BadgeType, RankPeriod, ReviewStatus
from app.schemas.base import CamelModel
from app.schemas.catalogue import CategoryResponse


# ---------- Verified-Buyer Reviews ----------
class ReviewCreateRequest(CamelModel):
    order_item_id: str = Field(min_length=1, max_length=64)
    product_stars: StrictInt = Field(ge=1, le=5)
    seller_stars: StrictInt | None = Field(default=None, ge=1, le=5)
    body: str | None = Field(default=None, max_length=2000)


class ReviewUpdateRequest(CamelModel):
    product_stars: StrictInt | None = Field(default=None, ge=1, le=5)
    seller_stars: StrictInt | None = Field(default=None, ge=1, le=5)
    body: str | None = Field(default=None, max_length=2000)


class SellerReviewReplyRequest(CamelModel):
    reply: str = Field(min_length=2, max_length=1000)


class AdminReviewModerationRequest(CamelModel):
    decision: Literal["HIDE", "RESTORE"]
    reason: str | None = Field(default=None, max_length=1000)


class AdminReviewHideRequest(CamelModel):
    reason: str = Field(min_length=1, max_length=1000)


class PublicReviewItemResponse(CamelModel):
    id: str
    order_item_id: str
    product_id: str
    product_title: str
    product_slug: str
    seller_id: str
    seller_shop_name: str
    author_name: str
    product_stars: int
    seller_stars: int | None
    body: str | None
    seller_response: str | None
    seller_responded_at: datetime | None
    created_at: datetime
    updated_at: datetime


class PublicReviewListResponse(CamelModel):
    rating_avg: float | None
    rating_count: int
    min_count_to_show_rating: int
    items: list[PublicReviewItemResponse]
    page: int = 1
    page_size: int = 24
    total: int = 0


class AdminReviewItemResponse(PublicReviewItemResponse):
    author_email: str
    status: ReviewStatus
    hidden_reason: str | None


class AdminReviewListResponse(CamelModel):
    items: list[AdminReviewItemResponse]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


# ---------- Badges, Leaderboard & Seller Performance ----------
class SellerBadgeResponse(CamelModel):
    type: BadgeType
    scope: str
    awarded_at: datetime


class LeaderboardEntryResponse(CamelModel):
    rank: int
    seller_id: str
    shop_name: str
    slug: str
    city: str
    region: str | None
    profile_image_url: str | None
    categories: list[CategoryResponse]
    sales_display_mode: str
    sales_band_label: str
    exact_net_sales_minor: int | None = None
    completed_orders: int
    rating_avg: float | None
    rating_count: int
    min_count_to_show_rating: int
    score_enabled: bool = False
    performance_score: float | None = None
    badges: list[BadgeType] = Field(default_factory=list)


class LeaderboardResponse(CamelModel):
    period: RankPeriod
    scope: str
    timezone: str
    week_starts_on: str
    period_start_eat: datetime
    period_end_eat: datetime | None
    sales_display_mode: str
    score_enabled: bool
    min_count_to_show_rating: int
    entries: list[LeaderboardEntryResponse]
    page: int = 1
    page_size: int = 50
    total: int = 0


class SellerPeriodPerformanceItem(CamelModel):
    period: RankPeriod
    period_start_eat: datetime
    period_end_eat: datetime | None
    rank: int | None
    net_sales_minor: int
    sales_band_label: str
    completed_orders: int
    accepted_orders: int
    fulfilled_orders: int
    fulfilment_rate_pct: float
    rating_avg: float | None
    rating_count: int
    score_enabled: bool
    score: float | None
    score_breakdown: dict[str, Any] | None


class SellerPerformanceResponse(CamelModel):
    timezone: str
    min_count_to_show_rating: int
    score_enabled: bool
    badges: list[SellerBadgeResponse]
    periods: list[SellerPeriodPerformanceItem]

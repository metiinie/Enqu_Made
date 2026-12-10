from datetime import datetime
from typing import Any, Literal

from pydantic import Field, StrictInt, field_validator

from app.models.enums import ProductStatus, SellerStatus
from app.schemas.base import CamelModel, validate_safe_media_url


class CategoryResponse(CamelModel):
    id: str
    name: str
    slug: str
    parent_id: str | None
    position: int
    is_active: bool
    created_at: datetime


class CategoryCreateRequest(CamelModel):
    name: str = Field(min_length=2, max_length=120)
    slug: str | None = Field(default=None, max_length=140)
    parent_id: str | None = None
    position: int | None = Field(default=None, ge=0)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Category name must be at least 2 characters")
        return cleaned


class CategoryUpdateRequest(CamelModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    slug: str | None = Field(default=None, min_length=2, max_length=140)
    parent_id: str | None = None
    clear_parent: bool = False
    position: int | None = Field(default=None, ge=0)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def clean_optional_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Category name must be at least 2 characters")
        return cleaned


class CategoryReorderRequest(CamelModel):
    ordered_ids: list[str] = Field(min_length=1)


# ---------- Products ----------
class ProductImageInput(CamelModel):
    url: str = Field(min_length=5, max_length=512)
    alt: str | None = Field(default=None, max_length=255)
    position: int = Field(default=0, ge=0)

    @field_validator("url")
    @classmethod
    def check_url_scheme(cls, v: str) -> str:
        return validate_safe_media_url(v)


class ProductImageResponse(CamelModel):
    id: str
    url: str
    alt: str | None
    position: int


class ProductCreateRequest(CamelModel):
    title: str = Field(min_length=2, max_length=200)
    category_id: str = Field(min_length=1, max_length=64)
    description: str = Field(min_length=10, max_length=5000)
    materials: str | None = Field(default=None, max_length=255)
    dimensions: str | None = Field(default=None, max_length=160)
    attributes: dict[str, Any] | None = None
    price_minor: StrictInt = Field(gt=0)
    stock: StrictInt = Field(ge=0, default=0)
    lead_time_days: StrictInt | None = Field(default=None, ge=0, le=180)
    images: list[ProductImageInput] = Field(default_factory=list)
    submit_for_publish: bool = False

    @field_validator("title", "description")
    @classmethod
    def clean_text_fields(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


class ProductUpdateRequest(CamelModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    category_id: str | None = Field(default=None, min_length=1, max_length=64)
    description: str | None = Field(default=None, min_length=10, max_length=5000)
    materials: str | None = Field(default=None, max_length=255)
    dimensions: str | None = Field(default=None, max_length=160)
    attributes: dict[str, Any] | None = None
    price_minor: StrictInt | None = Field(default=None, gt=0)
    stock: StrictInt | None = Field(default=None, ge=0)
    lead_time_days: StrictInt | None = Field(default=None, ge=0, le=180)
    clear_lead_time: bool = False
    images: list[ProductImageInput] | None = None


class SellerProductResponse(CamelModel):
    id: str
    seller_id: str
    category_id: str
    category_name: str
    title: str
    slug: str
    description: str
    materials: str | None
    dimensions: str | None
    attributes: dict[str, Any] | None
    price_minor: int
    base_price_minor: int
    commission_bps: int
    commission_minor: int
    listing_price_minor: int
    currency: str
    stock: int
    lead_time_days: int | None = None
    status: ProductStatus
    status_reason: str | None
    published_at: datetime | None
    created_at: datetime
    updated_at: datetime
    images: list[ProductImageResponse]


ProductSortOption = Literal[
    "newest",
    "price_asc",
    "price_desc",
    "title_asc",
    "priceAsc",
    "priceDesc",
    "topRated",
    "top_rated",
    "bestSelling",
    "best_selling",
]


class PublicProductSummary(CamelModel):
    id: str
    title: str
    slug: str
    price_minor: int
    currency: str
    stock: int
    lead_time_days: int | None = None
    category_id: str
    category_name: str
    category_slug: str
    seller_id: str
    seller_shop_name: str
    seller_slug: str
    seller_city: str
    primary_image_url: str | None
    primary_image_alt: str | None
    rating_avg: float | None = None
    rating_count: int = 0
    published_at: datetime | None


class PublicProductDetail(PublicProductSummary):
    description: str
    materials: str | None
    dimensions: str | None
    attributes: dict[str, Any] | None
    images: list[ProductImageResponse]
    delivery_mode: str = "ADMIN"
    service_cities: list[str] = Field(default_factory=list)


class PublicProductListResponse(CamelModel):
    items: list[PublicProductSummary]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 24


ProductModerationDecision = Literal["APPROVE", "REJECT", "PAUSE"]


class AdminProductItem(SellerProductResponse):
    seller_shop_name: str
    seller_slug: str
    seller_status: SellerStatus


class AdminProductListResponse(CamelModel):
    items: list[AdminProductItem]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


class AdminProductModerationRequest(CamelModel):
    decision: ProductModerationDecision
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("decision", mode="before")
    @classmethod
    def normalize_product_decision(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip().upper()
        return v

from datetime import datetime
from typing import Literal

from pydantic import EmailStr, Field, field_validator

from app.models.enums import BadgeType, SellerStatus
from app.schemas.base import CamelModel, validate_safe_media_url
from app.schemas.catalogue import CategoryResponse

DocumentKind = Literal["ID", "BUSINESS_LICENSE", "OTHER"]
SellerDecisionKind = Literal["APPROVE", "REJECT", "NEEDS_INFO", "SUSPEND", "REVERIFY", "REINSTATE"]


class SellerDocumentInput(CamelModel):
    kind: DocumentKind = "ID"
    file_key: str = Field(min_length=5, max_length=512)
    original_filename: str | None = Field(default=None, max_length=255)


class SellerDocumentSummary(CamelModel):
    id: str
    kind: str
    original_filename: str | None = None
    created_at: datetime


class SellerApplicationRequest(CamelModel):
    shop_name: str = Field(min_length=2, max_length=160)
    city: str = Field(min_length=2, max_length=100)
    region: str | None = Field(default=None, max_length=100)
    bio: str = Field(min_length=10, max_length=2000)
    category_ids: list[str] = Field(min_length=1, max_length=10)
    contact_preference: str | None = Field(default=None, max_length=120)
    owner_full_name: str | None = Field(default=None, max_length=160)
    contact_phone: str | None = Field(default=None, max_length=32)
    workshop_address: str | None = Field(default=None, max_length=255)
    national_id_number: str | None = Field(default=None, max_length=64)
    business_license_number: str | None = Field(default=None, max_length=64)
    years_experience: int | None = Field(default=None, ge=0, le=100)
    profile_image_url: str | None = Field(default=None, max_length=512)
    documents: list[SellerDocumentInput] = Field(default_factory=list, max_length=10)
    keep_document_ids: list[str] | None = Field(default=None, max_length=10)

    @field_validator("shop_name", "city", "bio")
    @classmethod
    def strip_required_text(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned

    @field_validator("profile_image_url")
    @classmethod
    def check_optional_profile_image_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        return validate_safe_media_url(cleaned)


class SellerShopUpdateRequest(CamelModel):
    shop_name: str | None = Field(default=None, min_length=2, max_length=160)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    region: str | None = Field(default=None, max_length=100)
    bio: str | None = Field(default=None, max_length=2000)
    category_ids: list[str] | None = Field(default=None, min_length=1, max_length=10)
    profile_image_url: str | None = Field(default=None, max_length=512)
    cover_image_url: str | None = Field(default=None, max_length=512)
    contact_preference: str | None = Field(default=None, max_length=120)
    owner_full_name: str | None = Field(default=None, max_length=160)
    contact_phone: str | None = Field(default=None, max_length=32)
    workshop_address: str | None = Field(default=None, max_length=255)
    years_experience: int | None = Field(default=None, ge=0, le=100)

    @field_validator("profile_image_url", "cover_image_url")
    @classmethod
    def check_optional_media_url(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            return None
        return validate_safe_media_url(cleaned)


class SellerProfileResponse(CamelModel):
    id: str
    user_id: str
    shop_name: str
    slug: str
    bio: str | None
    city: str
    region: str | None
    profile_image_url: str | None
    cover_image_url: str | None
    contact_preference: str | None
    owner_full_name: str | None = None
    contact_phone: str | None = None
    workshop_address: str | None = None
    national_id_number: str | None = None
    business_license_number: str | None = None
    years_experience: int | None = None
    status: SellerStatus
    status_reason: str | None
    applied_at: datetime
    approved_at: datetime | None
    verified_at: datetime | None
    categories: list[CategoryResponse]
    document_count: int
    documents: list[SellerDocumentSummary] = Field(default_factory=list)


class MySellerApplicationResponse(CamelModel):
    application: SellerProfileResponse | None


class SellerPayoutAccountResponse(CamelModel):
    id: str
    label: str | None = None
    method: str
    bank_or_provider: str
    account_name: str
    masked_account_number: str
    is_default: bool = False
    created_at: datetime | None = None


class AdminSellerDocumentItem(CamelModel):
    id: str
    kind: str
    original_filename: str | None = None
    signed_url: str
    created_at: datetime


class AdminSellerItem(CamelModel):
    id: str
    user_id: str
    applicant_name: str
    applicant_email: str
    shop_name: str
    slug: str
    bio: str | None
    city: str
    region: str | None
    profile_image_url: str | None = None
    contact_preference: str | None
    owner_full_name: str | None = None
    contact_phone: str | None = None
    workshop_address: str | None = None
    national_id_number: str | None = None
    business_license_number: str | None = None
    years_experience: int | None = None
    status: SellerStatus
    status_reason: str | None
    applied_at: datetime
    approved_at: datetime | None
    verified_at: datetime | None
    categories: list[CategoryResponse]
    documents: list[AdminSellerDocumentItem]
    payout_accounts_summary: list[SellerPayoutAccountResponse] = Field(default_factory=list)


class AdminSellerListResponse(CamelModel):
    items: list[AdminSellerItem]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


class AdminSellerDocumentUrlResponse(CamelModel):
    id: str
    kind: str
    signed_url: str
    expires_seconds: int


class AdminSellerDecisionRequest(CamelModel):
    decision: SellerDecisionKind
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("decision", mode="before")
    @classmethod
    def normalize_decision(cls, v: object) -> object:
        if isinstance(v, str):
            norm = v.strip().upper().replace("-", "_")
            if norm == "NEEDSINFO":
                return "NEEDS_INFO"
            return norm
        return v


class PublicArtisanSummary(CamelModel):
    id: str
    shop_name: str
    slug: str
    bio: str | None
    city: str
    region: str | None
    profile_image_url: str | None
    cover_image_url: str | None
    years_experience: int | None = None
    approved_at: datetime | None
    verified_at: datetime | None
    is_new_artisan: bool = False
    rank: int | None = None
    completed_sales_count: int = 0
    rating_avg: float | None = None
    rating_count: int = 0
    badges: list[BadgeType] = Field(default_factory=list)
    categories: list[CategoryResponse]


class EnquiryCreateRequest(CamelModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    message: str = Field(min_length=10, max_length=2000)
    product_id: str | None = Field(default=None, max_length=64)

    @field_validator("name", "message")
    @classmethod
    def clean_enquiry_text(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


class PublicEnquiryCreateRequest(EnquiryCreateRequest):
    seller_id: str | None = Field(default=None, max_length=64)
    seller_slug: str | None = Field(default=None, max_length=180)


class EnquiryCreatedResponse(CamelModel):
    id: str
    status: str
    created_at: datetime


class SellerPayoutMethodRequest(CamelModel):
    method: str = Field(min_length=2, max_length=80)
    bank_or_provider: str = Field(min_length=2, max_length=120)
    account_name: str = Field(min_length=2, max_length=160)
    account_number: str = Field(min_length=4, max_length=80)
    label: str | None = Field(default=None, max_length=60)
    is_default: bool = False


class SellerPayoutMethodResponse(CamelModel):
    configured: bool
    method: str | None = None
    bank_or_provider: str | None = None
    account_name: str | None = None
    masked_account_number: str | None = None
    accounts: list[SellerPayoutAccountResponse] = Field(default_factory=list)

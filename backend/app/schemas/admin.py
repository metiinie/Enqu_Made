from datetime import datetime
from typing import Any

from pydantic import Field

from app.models.enums import ContentStatus, FeatureType, Role, SellerStatus, UserStatus
from app.schemas.base import CamelModel
from app.services.settings import SettingValueType


class AdminOverviewResponse(CamelModel):
    total_users: int
    total_categories: int
    active_categories: int
    unconfirmed_settings_count: int
    commission_configured: bool
    stale_unaccepted_shipments_count: int = 0
    pending_refunds_count: int = 0
    pending_manual_refunds_count: int = 0
    pending_sellers_count: int = 0
    unread_notifications_count: int = 0
    active_carts_count: int = 0
    pending_products_count: int = 0
    open_enquiries_count: int = 0
    pending_payouts_count: int = 0
    total_orders_count: int = 0


class AdminUserItem(CamelModel):
    id: str
    name: str
    email: str
    phone: str | None
    role: Role
    status: UserStatus
    seller_status: SellerStatus | None = None
    seller_shop_name: str | None = None
    orders_count: int = 0
    active_cart_items_count: int = 0
    wishlist_count: int = 0
    created_at: datetime


class AdminUserListResponse(CamelModel):
    items: list[AdminUserItem]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


class UserStatusUpdateRequest(CamelModel):
    status: UserStatus
    reason: str | None = Field(default=None, max_length=500)


class SettingItemResponse(CamelModel):
    key: str
    value: Any
    default_value: Any
    value_type: SettingValueType
    options: list[str]
    group: str
    label: str
    description: str
    requires_confirmation: bool
    is_confirmed: bool
    confirmed_at: datetime | None = None
    confirmed_by_id: str | None = None
    updated_by_id: str | None
    updated_at: datetime | None


class SettingUpdateRequest(CamelModel):
    value: Any


class AuditLogItemResponse(CamelModel):
    id: str
    actor_id: str | None = None
    actor_email: str
    actor_name: str
    action: str
    entity_type: str
    entity_id: str
    details: dict[str, Any] | None = None
    metadata: dict[str, Any] | None = None
    ip_address: str | None = None
    request_id: str | None = None
    created_at: datetime


class AuditLogListResponse(CamelModel):
    items: list[AuditLogItemResponse]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


class HomepageFeatureResponse(CamelModel):
    id: str
    type: FeatureType
    ref_id: str | None
    payload: dict[str, Any] | None
    position: int
    is_active: bool
    created_at: datetime


class HomepageFeatureCreateRequest(CamelModel):
    type: FeatureType
    ref_id: str | None = Field(default=None, max_length=64)
    payload: dict[str, Any] | None = None
    position: int | None = Field(default=None, ge=0)
    is_active: bool = True


class HomepageFeatureUpdateRequest(CamelModel):
    payload: dict[str, Any] | None = None
    position: int | None = Field(default=None, ge=0)
    is_active: bool | None = None


class AdminContentPageUpdateRequest(CamelModel):
    title: str = Field(min_length=2, max_length=200)
    body_markdown: str = Field(min_length=10, max_length=50_000)
    status: ContentStatus = ContentStatus.DRAFT


class AdminNotificationItem(CamelModel):
    id: str
    kind: str
    severity: str
    title: str
    message: str
    href: str | None = None
    actor_user_id: str | None = None
    actor_label: str | None = None
    entity_type: str | None = None
    entity_id: str | None = None
    details: dict[str, Any] | None = None
    is_read: bool
    read_at: datetime | None = None
    created_at: datetime


class AdminNotificationListResponse(CamelModel):
    items: list[AdminNotificationItem]
    total: int
    unread_count: int
    limit: int
    offset: int


class AdminNotificationMarkAllReadResponse(CamelModel):
    marked_read: int


class AdminCartItemResponse(CamelModel):
    product_id: str
    title: str
    slug: str
    seller_id: str
    seller_shop_name: str
    seller_slug: str
    unit_price_minor: int
    quantity: int
    line_total_minor: int
    available_stock: int
    primary_image_url: str | None = None


class AdminActiveCartResponse(CamelModel):
    cart_id: str
    user_id: str
    customer_name: str
    customer_email: str
    total_units: int
    subtotal_minor: int
    updated_at: datetime
    items: list[AdminCartItemResponse]


class AdminActiveCartListResponse(CamelModel):
    items: list[AdminActiveCartResponse]
    total: int
    limit: int
    offset: int

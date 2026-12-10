from datetime import datetime
from typing import Any, Literal

from pydantic import Field, StrictInt, field_validator

from app.models.enums import (
    ItemStatus,
    OrderEventType,
    OrderStatus,
    PaymentStatus,
    RefundKind,
    RefundReason,
    RefundStatus,
    ShipmentStatus,
)
from app.schemas.base import CamelModel


# ---------- Cart ----------
class CartLineInput(CamelModel):
    product_id: str = Field(min_length=1, max_length=64)
    quantity: StrictInt = Field(ge=1, le=99)


class CartItemUpdateRequest(CamelModel):
    quantity: StrictInt = Field(ge=0, le=99)


class CartMergeRequest(CamelModel):
    items: list[CartLineInput] = Field(default_factory=list, max_length=50)


class CartQuoteRequest(CamelModel):
    items: list[CartLineInput] = Field(default_factory=list, max_length=50)


class CartAddEventRequest(CamelModel):
    product_id: str = Field(min_length=1, max_length=64)
    quantity: StrictInt = Field(ge=1, le=99)
    added_quantity: StrictInt = Field(default=1, ge=1, le=99)


class CartAddEventResponse(CamelModel):
    recorded: bool
    notification_id: str | None = None


class CartLineResponse(CamelModel):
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
    primary_image_url: str | None
    is_available: bool
    unavailable_reason: str | None = None


class CartResponse(CamelModel):
    items: list[CartLineResponse]
    subtotal_minor: int
    currency: str = "ETB"
    warnings: list[str] = Field(default_factory=list)


# ---------- Addresses & Delivery Zones ----------
class AddressCreateRequest(CamelModel):
    label: str | None = Field(default=None, max_length=64)
    full_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=6, max_length=32)
    city: str = Field(min_length=2, max_length=100)
    sub_city: str | None = Field(default=None, max_length=100)
    line1: str = Field(min_length=3, max_length=255)
    notes: str | None = Field(default=None, max_length=500)
    is_default: bool = False

    @field_validator("full_name", "phone", "city", "line1")
    @classmethod
    def clean_required(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


class AddressUpdateRequest(CamelModel):
    label: str | None = Field(default=None, max_length=64)
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Field(default=None, min_length=6, max_length=32)
    city: str | None = Field(default=None, min_length=2, max_length=100)
    sub_city: str | None = Field(default=None, max_length=100)
    line1: str | None = Field(default=None, min_length=3, max_length=255)
    notes: str | None = Field(default=None, max_length=500)
    is_default: bool | None = None


class AddressResponse(CamelModel):
    id: str
    label: str | None
    full_name: str
    phone: str
    city: str
    sub_city: str | None
    line1: str
    notes: str | None
    is_default: bool
    created_at: datetime


class DeliveryZoneResponse(CamelModel):
    id: str
    name: str
    cities: list[str]
    fee_minor: int
    is_active: bool


class CanonicalCityResponse(CamelModel):
    slug: str
    name_en: str
    name_am: str
    region: str
    in_active_zone: bool = False
    zone_name: str | None = None
    fee_minor: int | None = None


class DeliveryZoneCreateRequest(CamelModel):
    name: str = Field(min_length=2, max_length=120)
    cities: list[str] = Field(min_length=1, max_length=100)
    fee_minor: StrictInt = Field(ge=0)
    is_active: bool = True


class DeliveryZoneUpdateRequest(CamelModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    cities: list[str] | None = Field(default=None, min_length=1, max_length=100)
    fee_minor: StrictInt | None = Field(default=None, ge=0)
    is_active: bool | None = None


# ---------- Checkout & Orders ----------
class CheckoutQuoteRequest(CamelModel):
    address_id: str = Field(min_length=1, max_length=64)


class CheckoutQuoteLineResponse(CamelModel):
    product_id: str
    title: str
    unit_price_minor: int
    quantity: int
    seller_id: str
    lead_time_days: int | None = None


class CheckoutQuoteShipmentResponse(CamelModel):
    seller_id: str
    shop_name: str
    fee_minor: int
    method: str
    estimate: str


class CheckoutQuoteResponse(CamelModel):
    lines: list[CheckoutQuoteLineResponse] = Field(default_factory=list)
    shipments: list[CheckoutQuoteShipmentResponse] = Field(default_factory=list)
    subtotal_minor: int
    shipment_count: int
    fee_per_shipment_minor: int
    delivery_fee_minor: int
    discount_minor: int = 0
    total_minor: int
    currency: str = "ETB"
    delivery_mode: str
    zone_name: str
    warnings: list[str] = Field(default_factory=list)


class CheckoutSubmitRequest(CamelModel):
    address_id: str = Field(min_length=1, max_length=64)
    idempotency_key: str = Field(min_length=8, max_length=128)
    customer_note: str | None = Field(default=None, max_length=1000)


class OrderEventResponse(CamelModel):
    id: str
    order_id: str
    shipment_id: str | None = None
    order_item_id: str | None = None
    type: OrderEventType
    from_status: str | None = None
    to_status: str | None = None
    actor_id: str | None = None
    actor_role: str | None = None
    note: str | None = None
    created_at: datetime


class ShipmentEventResponse(CamelModel):
    id: str
    status: str
    type: OrderEventType | None = None
    from_status: str | None = None
    to_status: str | None = None
    note: str | None
    actor_id: str | None
    actor_role: str | None = None
    created_at: datetime


class ShipmentResponse(CamelModel):
    id: str
    seller_id: str
    method: str
    fee_minor: int
    tracking_ref: str | None
    status: ShipmentStatus
    accepted_at: datetime | None = None
    dispatched_at: datetime | None = None
    delivered_at: datetime | None = None
    cancelled_at: datetime | None = None
    events: list[ShipmentEventResponse]


class OrderItemResponse(CamelModel):
    id: str
    shipment_id: str | None = None
    product_id: str
    seller_id: str
    seller_shop_name: str
    seller_slug: str
    title_snapshot: str
    base_unit_price_minor: int | None = None
    unit_price_minor: int
    quantity: int
    line_total_minor: int
    status: ItemStatus
    platform_fee_minor: int
    refunded_quantity: int
    refunded_minor: int
    delivered_at: datetime | None
    rank_excluded_at: datetime | None = None
    rank_excluded_reason: str | None = None
    has_review: bool = False
    review_id: str | None = None
    review_product_stars: int | None = None
    review_seller_stars: int | None = None
    review_body: str | None = None


class OrderSummaryResponse(CamelModel):
    id: str
    order_number: str
    status: OrderStatus
    payment_status: PaymentStatus
    subtotal_minor: int
    delivery_fee_minor: int
    discount_minor: int
    total_minor: int
    currency: str
    item_count: int
    placed_at: datetime
    reserved_until: datetime | None


class OrderRefundSummaryResponse(CamelModel):
    id: str
    order_item_id: str | None
    kind: RefundKind = RefundKind.ITEM
    reason_code: RefundReason = RefundReason.OTHER
    amount_minor: int
    reason: str
    status: RefundStatus
    created_at: datetime
    processed_at: datetime | None


class OrderDetailResponse(CamelModel):
    id: str
    order_number: str
    customer_id: str
    status: OrderStatus
    payment_status: PaymentStatus
    subtotal_minor: int
    delivery_fee_minor: int
    discount_minor: int
    total_minor: int
    currency: str
    shipping_address: dict[str, Any]
    customer_note: str | None
    reserved_until: datetime | None
    placed_at: datetime
    tx_ref: str | None = None
    payment_provider: str | None = None
    items: list[OrderItemResponse]
    shipments: list[ShipmentResponse]
    events: list[OrderEventResponse] = Field(default_factory=list)
    refunds: list[OrderRefundSummaryResponse] = Field(default_factory=list)


class CheckoutCreatedResponse(CamelModel):
    order_id: str = ""
    order: OrderDetailResponse
    checkout_url: str
    tx_ref: str


class VerifyPaymentRequest(CamelModel):
    tx_ref: str = Field(min_length=4, max_length=160)


class MockPaymentSimulateRequest(CamelModel):
    tx_ref: str = Field(min_length=4, max_length=160)
    outcome: Literal["SUCCESS", "FAILED"]

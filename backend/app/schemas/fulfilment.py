"""Schemas for Phase 5: fulfilment, seller dashboard, refunds, payouts, enquiries, and reports."""

from datetime import datetime
from typing import Any, Literal

from pydantic import Field, StrictInt, field_validator

from app.models.enums import (
    EnquiryStatus,
    ItemStatus,
    OrderStatus,
    PaymentStatus,
    PayoutItemKind,
    PayoutStatus,
    ProductStatus,
    RefundKind,
    RefundReason,
    RefundStatus,
    ShipmentStatus,
)
from app.schemas.base import CamelModel
from app.schemas.orders import OrderEventResponse, OrderItemResponse, ShipmentResponse


# ---------- Fulfilment & Order Management ----------
class OrderItemTransitionRequest(CamelModel):
    status: ItemStatus
    tracking_ref: str | None = Field(default=None, max_length=160)
    note: str | None = Field(default=None, max_length=500)


class ShipmentTransitionRequest(CamelModel):
    to: ShipmentStatus | None = None
    status: ShipmentStatus | None = None
    tracking_ref: str | None = Field(default=None, max_length=160)
    note: str | None = Field(default=None, max_length=500)


class RefundResponse(CamelModel):
    id: str
    order_id: str
    order_number: str
    order_item_id: str | None
    item_title: str | None = None
    payment_id: str | None
    kind: RefundKind = RefundKind.ITEM
    reason_code: RefundReason = RefundReason.OTHER
    amount_minor: int
    reason: str
    customer_note: str | None = None
    admin_note: str | None = None
    status: RefundStatus
    decided_by_id: str | None
    created_at: datetime
    processed_at: datetime | None


class SellerOrderSummaryResponse(CamelModel):
    order_id: str
    shipment_id: str | None = None
    order_number: str
    order_status: OrderStatus
    payment_status: PaymentStatus
    seller_item_count: int
    seller_gross_minor: int
    seller_refunded_minor: int
    seller_fee_minor: int
    seller_delivery_fee_minor: int = 0
    seller_net_minor: int
    shipment_status: str | None
    placed_at: datetime


class SellerOrderDetailResponse(CamelModel):
    order_id: str
    order_number: str
    order_status: OrderStatus
    payment_status: PaymentStatus
    shipping_address: dict[str, Any]
    customer_note: str | None
    placed_at: datetime
    seller_gross_minor: int
    seller_refunded_minor: int
    seller_fee_minor: int
    seller_delivery_fee_minor: int = 0
    seller_net_minor: int
    items: list[OrderItemResponse]
    shipment: ShipmentResponse | None
    events: list[OrderEventResponse] = Field(default_factory=list)
    refunds: list[RefundResponse] = Field(default_factory=list)


class AdminOrderSummaryResponse(CamelModel):
    id: str
    order_number: str
    customer_id: str
    customer_name: str
    customer_email: str
    status: OrderStatus
    payment_status: PaymentStatus
    subtotal_minor: int
    delivery_fee_minor: int
    total_minor: int
    refunded_minor: int
    item_count: int
    placed_at: datetime


class AdminOrderListResponse(CamelModel):
    items: list[AdminOrderSummaryResponse]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


class AdminOrderDetailResponse(CamelModel):
    id: str
    order_number: str
    customer_id: str
    customer_name: str
    customer_email: str
    status: OrderStatus
    payment_status: PaymentStatus
    subtotal_minor: int
    delivery_fee_minor: int
    discount_minor: int
    total_minor: int
    currency: str
    shipping_address: dict[str, Any]
    customer_note: str | None
    placed_at: datetime
    items: list[OrderItemResponse]
    shipments: list[ShipmentResponse]
    events: list[OrderEventResponse] = Field(default_factory=list)
    refunds: list[RefundResponse]


# ---------- Refunds ----------
class CustomerRefundCreateRequest(CamelModel):
    order_item_id: str = Field(min_length=1, max_length=64)
    amount_minor: StrictInt | None = Field(default=None, ge=1)
    reason_code: RefundReason = RefundReason.OTHER
    reason: str | None = Field(default=None, max_length=1000)
    note: str | None = Field(default=None, max_length=1000)


class AdminRefundCreateRequest(CamelModel):
    order_id: str = Field(min_length=1, max_length=64)
    order_item_id: str | None = Field(default=None, max_length=64)
    kind: RefundKind = RefundKind.ITEM
    reason_code: RefundReason = RefundReason.OTHER
    amount_minor: StrictInt = Field(ge=1)
    reason: str = Field(min_length=3, max_length=1000)
    force_manual: bool = False
    restock: bool = False


class AdminRefundDecisionRequest(CamelModel):
    decision: Literal["APPROVE", "REJECT"]
    reason: str | None = Field(default=None, max_length=1000)
    force_manual: bool = False
    restock: bool = False

    @field_validator("decision", mode="before")
    @classmethod
    def normalize_refund_decision(cls, v: object) -> object:
        if isinstance(v, str):
            return v.strip().upper()
        return v


class AdminRefundMarkProcessedRequest(CamelModel):
    reference_note: str | None = Field(default=None, max_length=500)
    restock: bool = False


# ---------- Seller Dashboard & Payouts ----------
class LowStockProductItem(CamelModel):
    id: str
    title: str
    slug: str
    stock: int
    status: ProductStatus


class SellerDashboardResponse(CamelModel):
    gross_delivered_sales_minor: int
    refunded_delivered_minor: int
    net_delivered_sales_minor: int
    platform_fees_minor: int
    delivery_fees_earned_minor: int = 0
    estimated_net_earnings_minor: int
    paid_payouts_minor: int
    pending_payouts_minor: int
    available_balance_minor: int
    completed_orders_count: int
    pending_items_count: int
    awaiting_acceptance_count: int = 0
    open_enquiries_count: int
    low_stock_products: list[LowStockProductItem]


class PayoutItemResponse(CamelModel):
    id: str
    order_item_id: str | None
    shipment_id: str | None = None
    kind: PayoutItemKind
    amount_minor: int
    note: str | None
    created_at: datetime


class PayoutResponse(CamelModel):
    id: str
    seller_id: str
    seller_shop_name: str
    amount_minor: int
    method: str | None
    reference: str | None
    status: PayoutStatus
    period_start: datetime | None
    period_end: datetime | None
    created_by_id: str | None
    paid_at: datetime | None
    created_at: datetime
    items: list[PayoutItemResponse] = Field(default_factory=list)


class AdminPayoutCreateRequest(CamelModel):
    seller_id: str = Field(min_length=1, max_length=64)
    amount_minor: StrictInt | None = Field(default=None, ge=1)
    order_item_ids: list[str] | None = None
    method: str = Field(min_length=2, max_length=80)
    reference: str | None = Field(default=None, max_length=160)
    period_start: datetime | None = None
    period_end: datetime | None = None
    mark_paid: bool = False


class AdminPayoutUpdateRequest(CamelModel):
    status: Literal["PAID", "CANCELLED"]
    method: str | None = Field(default=None, max_length=80)
    reference: str | None = Field(default=None, max_length=160)


# ---------- Enquiries ----------
class SellerEnquiryItemResponse(CamelModel):
    id: str
    seller_id: str
    product_id: str | None
    product_title: str | None
    name: str
    email: str
    message: str
    reply: str | None
    status: EnquiryStatus
    created_at: datetime


class AdminEnquiryItemResponse(SellerEnquiryItemResponse):
    seller_shop_name: str
    seller_slug: str


class AdminEnquiryListResponse(CamelModel):
    items: list[AdminEnquiryItemResponse]
    total: int
    limit: int
    offset: int
    page: int = 1
    page_size: int = 50


class SellerEnquiryReplyRequest(CamelModel):
    reply: str = Field(min_length=2, max_length=2000)

    @field_validator("reply")
    @classmethod
    def clean_reply(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Reply cannot be blank.")
        return cleaned


class AdminEnquiryUpdateRequest(CamelModel):
    status: EnquiryStatus | None = None
    reply: str | None = Field(default=None, max_length=2000)


# ---------- Admin Reports & Anomalies ----------
class CategorySalesReportItem(CamelModel):
    category_id: str
    category_name: str
    delivered_units: int
    net_sales_minor: int


class AdminReportsResponse(CamelModel):
    gross_paid_merchandise_minor: int
    delivery_fees_collected_minor: int
    processed_refunds_minor: int
    net_delivered_merchandise_minor: int
    platform_fees_earned_minor: int
    payouts_paid_minor: int
    orders_by_status: dict[str, int]
    approved_sellers_count: int
    published_products_count: int
    top_categories: list[CategorySalesReportItem]


class AdminAnomalyItem(CamelModel):
    kind: str
    seller_id: str
    shop_name: str
    detail: str


class AdminAnomalyReportResponse(CamelModel):
    generated_at: datetime
    items: list[AdminAnomalyItem]


class AdminRankExclusionRequest(CamelModel):
    reason: str = Field(min_length=3, max_length=500)

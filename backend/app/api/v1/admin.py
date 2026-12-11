from datetime import datetime, timedelta
from typing import Annotated

import sqlalchemy as sa
from fastapi import APIRouter, Body, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.api.v1.content import ContentPageResponse
from app.auth.guards import require_role
from app.core.dates import now_utc
from app.core.errors import ValidationAppError
from app.db.session import get_db
from app.models.catalogue import Category, Product
from app.models.commerce import Cart, CartItem, Order, Refund, Shipment, WishlistItem
from app.models.enums import (
    ContentStatus,
    EnquiryStatus,
    OrderStatus,
    PaymentStatus,
    PayoutStatus,
    ProductStatus,
    RefundStatus,
    ReviewStatus,
    Role,
    SellerStatus,
    ShipmentStatus,
    UserStatus,
)
from app.models.platform import AdminNotification
from app.models.seller import Enquiry, Payout, SellerProfile
from app.models.user import User
from app.providers.mail import Mailer, get_mailer
from app.providers.payments import PaymentProvider, get_payment_provider
from app.providers.storage import StorageAdapter, get_storage
from app.schemas.admin import (
    AdminActiveCartListResponse,
    AdminContentPageUpdateRequest,
    AdminNotificationItem,
    AdminNotificationListResponse,
    AdminNotificationMarkAllReadResponse,
    AdminOverviewResponse,
    AdminUserItem,
    AdminUserListResponse,
    AuditLogItemResponse,
    AuditLogListResponse,
    HomepageFeatureCreateRequest,
    HomepageFeatureResponse,
    HomepageFeatureUpdateRequest,
    SettingItemResponse,
    SettingUpdateRequest,
    UserStatusUpdateRequest,
)
from app.schemas.catalogue import (
    AdminProductItem,
    AdminProductListResponse,
    AdminProductModerationRequest,
    CategoryCreateRequest,
    CategoryReorderRequest,
    CategoryResponse,
    CategoryUpdateRequest,
)
from app.schemas.fulfilment import (
    AdminAnomalyReportResponse,
    AdminEnquiryItemResponse,
    AdminEnquiryListResponse,
    AdminEnquiryUpdateRequest,
    AdminOrderDetailResponse,
    AdminOrderListResponse,
    AdminPayoutCreateRequest,
    AdminPayoutUpdateRequest,
    AdminRankExclusionRequest,
    AdminRefundCreateRequest,
    AdminRefundDecisionRequest,
    AdminRefundMarkProcessedRequest,
    AdminReportsResponse,
    OrderItemTransitionRequest,
    PayoutResponse,
    RefundResponse,
    ShipmentTransitionRequest,
)
from app.schemas.orders import (
    DeliveryZoneCreateRequest,
    DeliveryZoneResponse,
    DeliveryZoneUpdateRequest,
)
from app.schemas.seller import (
    AdminSellerDecisionRequest,
    AdminSellerDocumentUrlResponse,
    AdminSellerItem,
    AdminSellerListResponse,
)
from app.schemas.trust import (
    AdminReviewHideRequest,
    AdminReviewItemResponse,
    AdminReviewListResponse,
    AdminReviewModerationRequest,
)
from app.services import addresses as addresses_service
from app.services import admin_notifications as admin_notifications_service
from app.services import audit as audit_service
from app.services import catalogue as catalogue_service
from app.services import content as content_service
from app.services import enquiries as enquiries_service
from app.services import fulfilment as fulfilment_service
from app.services import homepage as homepage_service
from app.services import payouts as payouts_service
from app.services import products as products_service
from app.services import rankings as rankings_service
from app.services import refunds as refunds_service
from app.services import reviews as reviews_service
from app.services import sellers as sellers_service
from app.services import settings as settings_service
from app.services import users as users_service

require_admin = require_role(Role.ADMIN)

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)


def _to_admin_user_item(
    user: User,
    *,
    orders_count: int = 0,
    active_cart_items_count: int = 0,
    wishlist_count: int = 0,
) -> AdminUserItem:
    seller = user.seller_profile
    return AdminUserItem(
        id=user.id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        status=user.status,
        seller_status=seller.status if seller is not None else None,
        seller_shop_name=seller.shop_name if seller is not None else None,
        orders_count=orders_count,
        active_cart_items_count=active_cart_items_count,
        wishlist_count=wishlist_count,
        created_at=user.created_at,
    )


@router.get("/overview", response_model=AdminOverviewResponse)
def get_overview(db: Session = Depends(get_db)) -> AdminOverviewResponse:
    total_users = int(db.execute(sa.select(sa.func.count(User.id))).scalar_one())
    total_categories = int(db.execute(sa.select(sa.func.count(Category.id))).scalar_one())
    active_categories = int(
        db.execute(
            sa.select(sa.func.count(Category.id)).where(Category.is_active.is_(True))
        ).scalar_one()
    )
    settings_items = settings_service.list_settings_with_metadata(db)
    unconfirmed_count = sum(1 for item in settings_items if not item["is_confirmed"])
    values = settings_service.get_all_setting_values(db)
    commission_configured = (
        values.get("fees.commissionBps") is not None
        or values.get("fees.commissionFixedMinor") is not None
    )

    accept_sla_hours = int(values.get("fulfilment.acceptWithinHours") or 48)
    stale_cutoff = now_utc() - timedelta(hours=accept_sla_hours)
    stale_unaccepted = int(
        db.execute(
            sa.select(sa.func.count(Shipment.id))
            .join(Order, Shipment.order_id == Order.id)
            .where(
                Order.status == OrderStatus.PAID,
                Order.payment_status == PaymentStatus.SUCCESS,
                Shipment.status == ShipmentStatus.PENDING,
                Shipment.created_at <= stale_cutoff,
            )
        ).scalar_one()
    )
    pending_refunds = int(
        db.execute(
            sa.select(sa.func.count(Refund.id)).where(Refund.status == RefundStatus.REQUESTED)
        ).scalar_one()
    )
    pending_manual_refunds = int(
        db.execute(
            sa.select(sa.func.count(Refund.id)).where(Refund.status == RefundStatus.PENDING_MANUAL)
        ).scalar_one()
    )
    pending_sellers = int(
        db.execute(
            sa.select(sa.func.count(SellerProfile.id)).where(
                SellerProfile.status == SellerStatus.PENDING
            )
        ).scalar_one()
    )
    unread_notifications = int(
        db.execute(
            sa.select(sa.func.count(AdminNotification.id)).where(
                AdminNotification.is_read.is_(False)
            )
        ).scalar_one()
    )
    active_carts = int(
        db.execute(sa.select(sa.func.count(sa.distinct(CartItem.cart_id)))).scalar_one()
    )
    pending_products = int(
        db.execute(
            sa.select(sa.func.count(Product.id)).where(
                Product.status == ProductStatus.PENDING_REVIEW,
                Product.deleted_at.is_(None),
            )
        ).scalar_one()
    )
    open_enquiries = int(
        db.execute(
            sa.select(sa.func.count(Enquiry.id)).where(Enquiry.status == EnquiryStatus.OPEN)
        ).scalar_one()
    )
    pending_payouts = int(
        db.execute(
            sa.select(sa.func.count(Payout.id)).where(Payout.status == PayoutStatus.PENDING)
        ).scalar_one()
    )
    total_orders = int(db.execute(sa.select(sa.func.count(Order.id))).scalar_one())

    return AdminOverviewResponse(
        total_users=total_users,
        total_categories=total_categories,
        active_categories=active_categories,
        unconfirmed_settings_count=unconfirmed_count,
        commission_configured=commission_configured,
        stale_unaccepted_shipments_count=stale_unaccepted,
        pending_refunds_count=pending_refunds,
        pending_manual_refunds_count=pending_manual_refunds,
        pending_sellers_count=pending_sellers,
        unread_notifications_count=unread_notifications,
        active_carts_count=active_carts,
        pending_products_count=pending_products,
        open_enquiries_count=open_enquiries,
        pending_payouts_count=pending_payouts,
        total_orders_count=total_orders,
    )


@router.get("/users", response_model=AdminUserListResponse)
def list_admin_users(
    q: str | None = Query(default=None, max_length=120),
    role: Role | None = Query(default=None),
    user_status: UserStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminUserListResponse:
    users, total = users_service.list_users(
        db, q=q, role=role, status=user_status, limit=limit, offset=offset
    )
    user_ids = [u.id for u in users]
    order_counts: dict[str, int] = {}
    cart_counts: dict[str, int] = {}
    wishlist_counts: dict[str, int] = {}
    if user_ids:
        order_counts = {
            str(uid): int(cnt)
            for uid, cnt in db.execute(
                sa.select(Order.customer_id, sa.func.count(Order.id))
                .where(Order.customer_id.in_(user_ids))
                .group_by(Order.customer_id)
            ).all()
        }
        cart_counts = {
            str(uid): int(cnt)
            for uid, cnt in db.execute(
                sa.select(Cart.user_id, sa.func.coalesce(sa.func.sum(CartItem.quantity), 0))
                .join(CartItem, Cart.id == CartItem.cart_id)
                .where(Cart.user_id.in_(user_ids))
                .group_by(Cart.user_id)
            ).all()
        }
        wishlist_counts = {
            str(uid): int(cnt)
            for uid, cnt in db.execute(
                sa.select(WishlistItem.user_id, sa.func.count(WishlistItem.id))
                .where(WishlistItem.user_id.in_(user_ids))
                .group_by(WishlistItem.user_id)
            ).all()
        }
    return AdminUserListResponse(
        items=[
            _to_admin_user_item(
                u,
                orders_count=order_counts.get(u.id, 0),
                active_cart_items_count=cart_counts.get(u.id, 0),
                wishlist_count=wishlist_counts.get(u.id, 0),
            )
            for u in users
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.patch("/users/{user_id}/status", response_model=AdminUserItem)
@router.patch("/users/{user_id}", response_model=AdminUserItem)
def change_user_status(
    user_id: str,
    payload: UserStatusUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserItem:
    updated = users_service.update_user_status(
        db,
        user_id=user_id,
        new_status=payload.status,
        actor_id=admin.id,
        reason=payload.reason,
    )
    return _to_admin_user_item(updated)


@router.get("/sellers", response_model=AdminSellerListResponse)
def list_admin_sellers(
    seller_status: SellerStatus | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage),
) -> AdminSellerListResponse:
    rows, total = sellers_service.list_sellers_for_admin(
        db, status=seller_status, q=q, limit=limit, offset=offset
    )
    return AdminSellerListResponse(
        items=[sellers_service.to_admin_seller_item(r, storage) for r in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/sellers/{seller_id}", response_model=AdminSellerItem)
def get_admin_seller(
    seller_id: str,
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage),
) -> AdminSellerItem:
    seller = sellers_service.get_seller_for_admin(db, seller_id)
    return sellers_service.to_admin_seller_item(seller, storage)


@router.get(
    "/sellers/{seller_id}/documents/{doc_id}/url",
    response_model=AdminSellerDocumentUrlResponse,
)
def get_admin_seller_document_url(
    seller_id: str,
    doc_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage),
) -> AdminSellerDocumentUrlResponse:
    return sellers_service.get_seller_document_signed_url(
        db,
        seller_id=seller_id,
        doc_id=doc_id,
        actor_id=admin.id,
        storage=storage,
    )


@router.get("/sellers/{seller_id}/documents/{doc_id}/content")
def get_admin_seller_document_content(
    seller_id: str,
    doc_id: str,
    db: Session = Depends(get_db),
    storage: StorageAdapter = Depends(get_storage),
) -> Response:
    content, media_type, filename = sellers_service.read_seller_document_content(
        db,
        seller_id=seller_id,
        doc_id=doc_id,
        storage=storage,
    )
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


@router.post("/sellers/{seller_id}/decision", response_model=AdminSellerItem)
def decide_admin_seller(
    seller_id: str,
    payload: AdminSellerDecisionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
    storage: StorageAdapter = Depends(get_storage),
) -> AdminSellerItem:
    updated = sellers_service.decide_seller_application(
        db,
        seller_id=seller_id,
        data=payload,
        actor_id=admin.id,
        mailer=mailer,
    )
    return sellers_service.to_admin_seller_item(updated, storage)


@router.get("/products", response_model=AdminProductListResponse)
def list_admin_products(
    product_status: ProductStatus | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminProductListResponse:
    rows, total = products_service.list_products_for_admin(
        db, status=product_status, q=q, limit=limit, offset=offset
    )
    commission_bps = products_service.get_commission_bps(db)
    return AdminProductListResponse(
        items=[
            products_service.to_admin_product_item(r, commission_bps=commission_bps) for r in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.post("/products/{product_id}/moderation", response_model=AdminProductItem)
@router.post("/products/{product_id}/decision", response_model=AdminProductItem)
def moderate_admin_product(
    product_id: str,
    payload: AdminProductModerationRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> AdminProductItem:
    updated = products_service.moderate_product(
        db,
        product_id=product_id,
        data=payload,
        actor_id=admin.id,
        mailer=mailer,
    )
    return products_service.to_admin_product_item(
        updated, commission_bps=products_service.get_commission_bps(db)
    )


# ---------- Admin Orders, Refunds, Payouts & Reports ----------
@router.get("/orders", response_model=AdminOrderListResponse)
def list_admin_orders(
    order_status: OrderStatus | None = Query(default=None, alias="status"),
    q: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminOrderListResponse:
    items, total = fulfilment_service.list_admin_orders(
        db, status=order_status, q=q, limit=limit, offset=offset
    )
    return AdminOrderListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/orders/{order_id}", response_model=AdminOrderDetailResponse)
def get_admin_order(
    order_id: str,
    db: Session = Depends(get_db),
) -> AdminOrderDetailResponse:
    return fulfilment_service.get_admin_order_detail(db, order_id)


@router.post(
    "/orders/{order_id}/shipments/{shipment_id}/transition",
    response_model=AdminOrderDetailResponse,
)
def transition_admin_shipment(
    order_id: str,
    shipment_id: str,
    payload: ShipmentTransitionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> AdminOrderDetailResponse:
    target_status = payload.to or payload.status
    if target_status is None:
        raise ValidationAppError("Target shipment status ('to') is required.")
    updated_order = fulfilment_service.transition_shipment_status(
        db,
        shipment_id=shipment_id,
        to_status=target_status,
        tracking_ref=payload.tracking_ref,
        note=payload.note,
        actor_id=admin.id,
        seller_id_scope=None,
        order_id_scope=order_id,
        is_admin=True,
        mailer=mailer,
    )
    return fulfilment_service.to_admin_order_detail(updated_order)


@router.post(
    "/orders/{order_id}/items/{item_id}/status",
    response_model=AdminOrderDetailResponse,
)
def transition_admin_order_item(
    order_id: str,
    item_id: str,
    payload: OrderItemTransitionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> AdminOrderDetailResponse:
    updated_order = fulfilment_service.transition_order_item_status(
        db,
        order_id=order_id,
        item_id=item_id,
        data=payload,
        actor_id=admin.id,
        seller_id_scope=None,
        is_admin=True,
        mailer=mailer,
    )
    return fulfilment_service.to_admin_order_detail(updated_order)


@router.post("/order-items/{item_id}/rank-exclusion", status_code=status.HTTP_204_NO_CONTENT)
def exclude_order_item_from_rankings(
    item_id: str,
    payload: AdminRankExclusionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    rankings_service.set_order_item_rank_exclusion(
        db,
        item_id=item_id,
        exclude=True,
        reason=payload.reason,
        actor_id=admin.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/order-items/{item_id}/rank-exclusion", status_code=status.HTTP_204_NO_CONTENT)
def restore_order_item_to_rankings(
    item_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    rankings_service.set_order_item_rank_exclusion(
        db,
        item_id=item_id,
        exclude=False,
        reason=None,
        actor_id=admin.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/refunds", response_model=list[RefundResponse])
def list_admin_refunds(
    refund_status: RefundStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[RefundResponse]:
    return refunds_service.list_admin_refunds(db, status=refund_status)


@router.post(
    "/refunds",
    response_model=RefundResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_refund(
    payload: AdminRefundCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
    mailer: Mailer = Depends(get_mailer),
) -> RefundResponse:
    return refunds_service.create_admin_refund(
        db,
        data=payload,
        actor_id=admin.id,
        payment_provider=payment_provider,
        mailer=mailer,
    )


@router.post("/refunds/{refund_id}/decision", response_model=RefundResponse)
def decide_admin_refund(
    refund_id: str,
    payload: AdminRefundDecisionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
    mailer: Mailer = Depends(get_mailer),
) -> RefundResponse:
    return refunds_service.decide_admin_refund(
        db,
        refund_id=refund_id,
        data=payload,
        actor_id=admin.id,
        payment_provider=payment_provider,
        mailer=mailer,
    )


@router.post("/refunds/{refund_id}/mark-processed", response_model=RefundResponse)
@router.post("/refunds/{refund_id}/process", response_model=RefundResponse)
def mark_admin_refund_processed(
    refund_id: str,
    payload: Annotated[AdminRefundMarkProcessedRequest | None, Body()] = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> RefundResponse:
    req = payload or AdminRefundMarkProcessedRequest()
    return refunds_service.mark_manual_refund_processed(
        db,
        refund_id=refund_id,
        data=req,
        actor_id=admin.id,
        mailer=mailer,
    )


@router.get("/payouts", response_model=list[PayoutResponse])
def list_admin_payouts(
    seller_id: str | None = Query(default=None, alias="sellerId"),
    payout_status: PayoutStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[PayoutResponse]:
    return payouts_service.list_admin_payouts(db, seller_id=seller_id, status=payout_status)


@router.post(
    "/payouts",
    response_model=PayoutResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_payout(
    payload: AdminPayoutCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PayoutResponse:
    return payouts_service.create_admin_payout(db, data=payload, actor_id=admin.id)


@router.patch("/payouts/{payout_id}", response_model=PayoutResponse)
def update_admin_payout(
    payout_id: str,
    payload: AdminPayoutUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PayoutResponse:
    return payouts_service.update_admin_payout(
        db, payout_id=payout_id, data=payload, actor_id=admin.id
    )


@router.post("/payouts/{payout_id}/mark-paid", response_model=PayoutResponse)
def mark_admin_payout_paid(
    payout_id: str,
    payload: Annotated[AdminPayoutUpdateRequest | None, Body()] = None,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> PayoutResponse:
    req = payload or AdminPayoutUpdateRequest(status="PAID")
    req.status = "PAID"
    return payouts_service.update_admin_payout(db, payout_id=payout_id, data=req, actor_id=admin.id)


@router.get("/reports", response_model=AdminReportsResponse)
@router.get("/reports/sales", response_model=AdminReportsResponse)
def get_admin_reports(db: Session = Depends(get_db)) -> AdminReportsResponse:
    return payouts_service.get_marketplace_reports(db)


@router.get("/reports/orders", response_model=dict[str, int])
def get_admin_order_reports(db: Session = Depends(get_db)) -> dict[str, int]:
    return payouts_service.get_marketplace_reports(db).orders_by_status


@router.get("/reports/anomalies", response_model=AdminAnomalyReportResponse)
def get_admin_anomaly_reports(db: Session = Depends(get_db)) -> AdminAnomalyReportResponse:
    return payouts_service.get_anomaly_reports(db)


@router.get("/enquiries", response_model=AdminEnquiryListResponse)
def list_admin_enquiries(
    enquiry_status: EnquiryStatus | None = Query(default=None, alias="status"),
    seller_id: str | None = Query(default=None, alias="sellerId"),
    page: int | None = Query(default=None, ge=1),
    page_size: int | None = Query(default=None, alias="pageSize", ge=1, le=50),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminEnquiryListResponse:
    eff_limit = page_size if page_size is not None else limit
    eff_offset = ((page - 1) * eff_limit) if page is not None else offset
    eff_page = page if page is not None else ((eff_offset // max(1, eff_limit)) + 1)
    items, total = enquiries_service.list_admin_enquiries(
        db,
        status=enquiry_status,
        seller_id=seller_id,
        limit=eff_limit,
        offset=eff_offset,
    )
    return AdminEnquiryListResponse(
        items=items,
        total=total,
        limit=eff_limit,
        offset=eff_offset,
        page=eff_page,
        page_size=eff_limit,
    )


@router.patch("/enquiries/{enquiry_id}", response_model=AdminEnquiryItemResponse)
def update_admin_enquiry(
    enquiry_id: str,
    payload: AdminEnquiryUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> AdminEnquiryItemResponse:
    if payload.status is None and (payload.reply is None or not payload.reply.strip()):
        raise ValidationAppError("Provide a status update or reply message.")
    return enquiries_service.update_admin_enquiry(
        db,
        enquiry_id=enquiry_id,
        status=payload.status,
        reply=payload.reply,
        actor_id=admin.id,
        mailer=mailer,
    )


@router.get("/notifications", response_model=AdminNotificationListResponse)
def list_admin_notifications(
    kind: str | None = Query(default=None, max_length=64),
    unread_only: bool = Query(default=False, alias="unreadOnly"),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminNotificationListResponse:
    rows, total, unread_count = admin_notifications_service.list_admin_notifications(
        db, kind=kind, unread_only=unread_only, limit=limit, offset=offset
    )
    return AdminNotificationListResponse(
        items=[AdminNotificationItem.model_validate(r) for r in rows],
        total=total,
        unread_count=unread_count,
        limit=limit,
        offset=offset,
    )


@router.post("/notifications/read-all", response_model=AdminNotificationMarkAllReadResponse)
def mark_all_admin_notifications_read(
    db: Session = Depends(get_db),
) -> AdminNotificationMarkAllReadResponse:
    marked = admin_notifications_service.mark_all_notifications_read(db)
    return AdminNotificationMarkAllReadResponse(marked_read=marked)


@router.post("/notifications/{notification_id}/read", response_model=AdminNotificationItem)
def mark_admin_notification_read(
    notification_id: str,
    db: Session = Depends(get_db),
) -> AdminNotificationItem:
    updated = admin_notifications_service.mark_notification_read(
        db, notification_id=notification_id
    )
    return AdminNotificationItem.model_validate(updated)


@router.get("/carts", response_model=AdminActiveCartListResponse)
def list_admin_carts(
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminActiveCartListResponse:
    items, total = admin_notifications_service.list_admin_active_carts(
        db, q=q, limit=limit, offset=offset
    )
    return AdminActiveCartListResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/reviews", response_model=AdminReviewListResponse)
def list_admin_reviews(
    review_status: ReviewStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminReviewListResponse:
    items, total = reviews_service.list_admin_reviews(
        db, status=review_status, limit=limit, offset=offset
    )
    return AdminReviewListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/reviews/{review_id}/moderation", response_model=AdminReviewItemResponse)
def moderate_admin_review(
    review_id: str,
    payload: AdminReviewModerationRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminReviewItemResponse:
    return reviews_service.moderate_admin_review(
        db,
        review_id=review_id,
        data=payload,
        actor_id=admin.id,
    )


@router.post("/reviews/{review_id}/hide", response_model=AdminReviewItemResponse)
def hide_admin_review(
    review_id: str,
    payload: AdminReviewHideRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminReviewItemResponse:
    return reviews_service.moderate_admin_review(
        db,
        review_id=review_id,
        data=AdminReviewModerationRequest(decision="HIDE", reason=payload.reason),
        actor_id=admin.id,
    )


@router.post("/reviews/{review_id}/unhide", response_model=AdminReviewItemResponse)
def unhide_admin_review(
    review_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminReviewItemResponse:
    return reviews_service.moderate_admin_review(
        db,
        review_id=review_id,
        data=AdminReviewModerationRequest(decision="RESTORE"),
        actor_id=admin.id,
    )


@router.get("/categories", response_model=list[CategoryResponse])
def list_admin_categories(db: Session = Depends(get_db)) -> list[CategoryResponse]:
    rows = catalogue_service.list_all_categories(db)
    return [CategoryResponse.model_validate(row) for row in rows]


@router.post(
    "/categories",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_category(
    payload: CategoryCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CategoryResponse:
    created = catalogue_service.create_category(db, payload, actor_id=admin.id)
    return CategoryResponse.model_validate(created)


@router.post("/categories/reorder", response_model=list[CategoryResponse])
def reorder_admin_categories(
    payload: CategoryReorderRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> list[CategoryResponse]:
    rows = catalogue_service.reorder_categories(
        db, ordered_ids=payload.ordered_ids, actor_id=admin.id
    )
    return [CategoryResponse.model_validate(row) for row in rows]


@router.patch("/categories/{category_id}", response_model=CategoryResponse)
def update_admin_category(
    category_id: str,
    payload: CategoryUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> CategoryResponse:
    updated = catalogue_service.update_category(
        db,
        category_id=category_id,
        data=payload,
        actor_id=admin.id,
    )
    return CategoryResponse.model_validate(updated)


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_category(
    category_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    catalogue_service.delete_category(
        db,
        category_id=category_id,
        actor_id=admin.id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/settings", response_model=list[SettingItemResponse])
def list_admin_settings(db: Session = Depends(get_db)) -> list[SettingItemResponse]:
    items = settings_service.list_settings_with_metadata(db)
    return [SettingItemResponse.model_validate(item) for item in items]


@router.post("/settings/{setting_key:path}/confirm", response_model=SettingItemResponse)
def confirm_admin_setting(
    setting_key: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SettingItemResponse:
    confirmed = settings_service.confirm_setting(db, key=setting_key, actor_id=admin.id)
    return SettingItemResponse.model_validate(confirmed)


@router.put("/settings/{setting_key:path}", response_model=SettingItemResponse)
def update_admin_setting(
    setting_key: str,
    payload: SettingUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SettingItemResponse:
    updated = settings_service.update_setting(
        db,
        key=setting_key,
        raw_value=payload.value,
        actor_id=admin.id,
    )
    return SettingItemResponse.model_validate(updated)


# ---------- Admin Content Pages ----------
@router.get("/content", response_model=list[ContentPageResponse])
def list_admin_content_pages(db: Session = Depends(get_db)) -> list[ContentPageResponse]:
    rows = content_service.list_all_content_pages(db)
    return [
        ContentPageResponse(
            slug=p.slug,
            title=p.title,
            body_markdown=p.body_markdown,
            status=p.status,
            is_draft=p.status == ContentStatus.DRAFT
            or "DRAFT: owner to confirm" in p.body_markdown,
            updated_at=p.updated_at,
        )
        for p in rows
    ]


@router.get("/content/{slug}", response_model=ContentPageResponse)
def get_admin_content_page(slug: str, db: Session = Depends(get_db)) -> ContentPageResponse:
    p = content_service.get_content_page_by_slug(db, slug)
    return ContentPageResponse(
        slug=p.slug,
        title=p.title,
        body_markdown=p.body_markdown,
        status=p.status,
        is_draft=p.status == ContentStatus.DRAFT or "DRAFT: owner to confirm" in p.body_markdown,
        updated_at=p.updated_at,
    )


@router.put("/content/{slug}", response_model=ContentPageResponse)
def update_admin_content_page(
    slug: str,
    payload: AdminContentPageUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> ContentPageResponse:
    p = content_service.update_content_page(
        db,
        slug=slug,
        title=payload.title,
        body_markdown=payload.body_markdown,
        status=payload.status,
        actor_id=admin.id,
    )
    return ContentPageResponse(
        slug=p.slug,
        title=p.title,
        body_markdown=p.body_markdown,
        status=p.status,
        is_draft=p.status == ContentStatus.DRAFT or "DRAFT: owner to confirm" in p.body_markdown,
        updated_at=p.updated_at,
    )


@router.get("/homepage", response_model=list[HomepageFeatureResponse])
def list_admin_homepage(db: Session = Depends(get_db)) -> list[HomepageFeatureResponse]:
    rows = homepage_service.list_admin_homepage_features(db)
    return [HomepageFeatureResponse.model_validate(r) for r in rows]


@router.post(
    "/homepage",
    response_model=HomepageFeatureResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_homepage_feature(
    payload: HomepageFeatureCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> HomepageFeatureResponse:
    created = homepage_service.create_homepage_feature(
        db,
        feature_type=payload.type,
        ref_id=payload.ref_id,
        payload=payload.payload,
        position=payload.position,
        is_active=payload.is_active,
        actor_id=admin.id,
    )
    return HomepageFeatureResponse.model_validate(created)


@router.patch("/homepage/{feature_id}", response_model=HomepageFeatureResponse)
def update_admin_homepage_feature(
    feature_id: str,
    payload: HomepageFeatureUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> HomepageFeatureResponse:
    updated = homepage_service.update_homepage_feature(
        db,
        feature_id=feature_id,
        payload=payload.payload,
        position=payload.position,
        is_active=payload.is_active,
        actor_id=admin.id,
    )
    return HomepageFeatureResponse.model_validate(updated)


@router.delete("/homepage/{feature_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_homepage_feature(
    feature_id: str,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> Response:
    homepage_service.delete_homepage_feature(db, feature_id=feature_id, actor_id=admin.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/delivery-zones", response_model=list[DeliveryZoneResponse])
def list_admin_delivery_zones(db: Session = Depends(get_db)) -> list[DeliveryZoneResponse]:
    rows = addresses_service.list_all_delivery_zones(db)
    return [DeliveryZoneResponse.model_validate(r) for r in rows]


@router.post(
    "/delivery-zones",
    response_model=DeliveryZoneResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_admin_delivery_zone(
    payload: DeliveryZoneCreateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeliveryZoneResponse:
    created = addresses_service.create_delivery_zone(db, data=payload, actor_id=admin.id)
    return DeliveryZoneResponse.model_validate(created)


@router.patch("/delivery-zones/{zone_id}", response_model=DeliveryZoneResponse)
def update_admin_delivery_zone(
    zone_id: str,
    payload: DeliveryZoneUpdateRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> DeliveryZoneResponse:
    updated = addresses_service.update_delivery_zone(
        db, zone_id=zone_id, data=payload, actor_id=admin.id
    )
    return DeliveryZoneResponse.model_validate(updated)


@router.get("/audit-logs", response_model=AuditLogListResponse)
@router.get("/audit-log", response_model=AuditLogListResponse)
def list_admin_audit_logs(
    entity_type: str | None = Query(default=None, alias="entityType", max_length=80),
    entity_id: str | None = Query(default=None, alias="entityId", max_length=64),
    actor_id: str | None = Query(default=None, alias="actorId", max_length=64),
    action: str | None = Query(default=None, max_length=120),
    from_date: datetime | None = Query(default=None, alias="fromDate"),
    to_date: datetime | None = Query(default=None, alias="toDate"),
    page: int | None = Query(default=None, ge=1),
    page_size: int | None = Query(default=None, alias="pageSize", ge=1, le=50),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AuditLogListResponse:
    eff_limit = page_size if page_size is not None else limit
    eff_offset = ((page - 1) * eff_limit) if page is not None else offset
    eff_page = page if page is not None else ((eff_offset // max(1, eff_limit)) + 1)
    rows, total = audit_service.list_audit_logs(
        db,
        entity_type=entity_type,
        entity_id=entity_id,
        actor_id=actor_id,
        action=action,
        from_date=from_date,
        to_date=to_date,
        limit=eff_limit,
        offset=eff_offset,
    )
    return AuditLogListResponse(
        items=[
            AuditLogItemResponse(
                id=row.id,
                actor_id=row.actor_id,
                actor_email=row.actor.email if row.actor is not None else "system@enkumade.local",
                actor_name=row.actor.name if row.actor is not None else "System",
                action=row.action,
                entity_type=row.entity_type,
                entity_id=row.entity_id,
                details=row.details,
                metadata=row.details,
                ip_address=row.ip_address,
                request_id=row.request_id,
                created_at=row.created_at,
            )
            for row in rows
        ],
        total=total,
        limit=eff_limit,
        offset=eff_offset,
        page=eff_page,
        page_size=eff_limit,
    )

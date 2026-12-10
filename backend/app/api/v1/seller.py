from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.guards import require_approved_seller, require_role, require_user
from app.core.errors import NotFoundError, ValidationAppError
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.enums import ItemStatus, Role
from app.models.seller import SellerProfile
from app.models.user import User
from app.providers.mail import Mailer, get_mailer
from app.schemas.catalogue import (
    ProductCreateRequest,
    ProductUpdateRequest,
    SellerProductResponse,
)
from app.schemas.fulfilment import (
    OrderItemTransitionRequest,
    PayoutResponse,
    SellerDashboardResponse,
    SellerEnquiryItemResponse,
    SellerEnquiryReplyRequest,
    SellerOrderDetailResponse,
    SellerOrderSummaryResponse,
    ShipmentTransitionRequest,
)
from app.schemas.seller import (
    MySellerApplicationResponse,
    SellerApplicationRequest,
    SellerPayoutAccountResponse,
    SellerPayoutMethodRequest,
    SellerPayoutMethodResponse,
    SellerProfileResponse,
    SellerShopUpdateRequest,
)
from app.schemas.trust import (
    PublicReviewItemResponse,
    SellerPerformanceResponse,
    SellerReviewReplyRequest,
)
from app.services import enquiries as enquiries_service
from app.services import fulfilment as fulfilment_service
from app.services import payouts as payouts_service
from app.services import products as products_service
from app.services import rankings as rankings_service
from app.services import reviews as reviews_service
from app.services import sellers as sellers_service

router = APIRouter(tags=["seller"])
require_seller_role = require_role(Role.SELLER)


def _require_seller_profile(db: Session, user: User) -> SellerProfile:
    profile = sellers_service.get_seller_profile_for_user(db, user.id)
    if profile is None:
        raise NotFoundError("Seller profile not found.")
    return profile


@router.get("/sellers/my-application", response_model=MySellerApplicationResponse)
@router.get("/seller/application", response_model=MySellerApplicationResponse)
def get_my_application(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> MySellerApplicationResponse:
    profile = sellers_service.get_seller_profile_for_user(db, user.id)
    if profile is None:
        return MySellerApplicationResponse(application=None)
    return MySellerApplicationResponse(
        application=sellers_service.to_seller_profile_response(profile)
    )


@router.post(
    "/sellers/apply",
    response_model=SellerProfileResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit("sellers.apply", limit=5, window_seconds=600, key_by_user=True))
    ],
)
def apply_as_seller(
    payload: SellerApplicationRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> SellerProfileResponse:
    profile = sellers_service.submit_seller_application(db, user=user, data=payload)
    return sellers_service.to_seller_profile_response(profile)


@router.get("/seller/dashboard", response_model=SellerDashboardResponse)
def get_my_dashboard(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerDashboardResponse:
    profile = _require_seller_profile(db, user)
    return fulfilment_service.get_seller_dashboard(db, profile)


@router.get("/seller/shop", response_model=SellerProfileResponse)
def get_my_shop(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerProfileResponse:
    profile = _require_seller_profile(db, user)
    return sellers_service.to_seller_profile_response(profile)


@router.patch("/seller/shop", response_model=SellerProfileResponse)
def update_my_shop(
    payload: SellerShopUpdateRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerProfileResponse:
    profile = sellers_service.update_seller_shop(db, user_id=user.id, data=payload)
    return sellers_service.to_seller_profile_response(profile)


@router.get("/seller/products", response_model=list[SellerProductResponse])
def list_my_products(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[SellerProductResponse]:
    profile = _require_seller_profile(db, user)
    rows = products_service.list_seller_products(db, profile.id)
    commission_bps = products_service.get_commission_bps(db)
    return [
        products_service.to_seller_product_response(r, commission_bps=commission_bps) for r in rows
    ]


@router.post(
    "/seller/products",
    response_model=SellerProductResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_my_product(
    payload: ProductCreateRequest,
    seller: SellerProfile = Depends(require_approved_seller),
    db: Session = Depends(get_db),
) -> SellerProductResponse:
    created = products_service.create_seller_product(db, seller=seller, data=payload)
    return products_service.to_seller_product_response(
        created, commission_bps=products_service.get_commission_bps(db)
    )


@router.get("/seller/products/{product_id}", response_model=SellerProductResponse)
def get_my_product(
    product_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerProductResponse:
    profile = _require_seller_profile(db, user)
    product = products_service.get_seller_product(db, product_id=product_id, seller_id=profile.id)
    return products_service.to_seller_product_response(
        product, commission_bps=products_service.get_commission_bps(db)
    )


@router.patch("/seller/products/{product_id}", response_model=SellerProductResponse)
def update_my_product(
    product_id: str,
    payload: ProductUpdateRequest,
    seller: SellerProfile = Depends(require_approved_seller),
    db: Session = Depends(get_db),
) -> SellerProductResponse:
    updated = products_service.update_seller_product(
        db, product_id=product_id, seller=seller, data=payload
    )
    return products_service.to_seller_product_response(
        updated, commission_bps=products_service.get_commission_bps(db)
    )


@router.post("/seller/products/{product_id}/publish", response_model=SellerProductResponse)
@router.post("/seller/products/{product_id}/submit", response_model=SellerProductResponse)
def publish_my_product(
    product_id: str,
    seller: SellerProfile = Depends(require_approved_seller),
    db: Session = Depends(get_db),
) -> SellerProductResponse:
    published = products_service.publish_seller_product(db, product_id=product_id, seller=seller)
    return products_service.to_seller_product_response(
        published, commission_bps=products_service.get_commission_bps(db)
    )


@router.post("/seller/products/{product_id}/pause", response_model=SellerProductResponse)
def pause_my_product(
    product_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerProductResponse:
    profile = _require_seller_profile(db, user)
    paused = products_service.pause_seller_product(db, product_id=product_id, seller_id=profile.id)
    return products_service.to_seller_product_response(
        paused, commission_bps=products_service.get_commission_bps(db)
    )


@router.post("/seller/products/{product_id}/resume", response_model=SellerProductResponse)
def resume_my_product(
    product_id: str,
    seller: SellerProfile = Depends(require_approved_seller),
    db: Session = Depends(get_db),
) -> SellerProductResponse:
    resumed = products_service.resume_seller_product(db, product_id=product_id, seller=seller)
    return products_service.to_seller_product_response(
        resumed, commission_bps=products_service.get_commission_bps(db)
    )


@router.delete("/seller/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_product(
    product_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> Response:
    profile = _require_seller_profile(db, user)
    products_service.delete_seller_product(db, product_id=product_id, seller_id=profile.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Seller Orders & Fulfilment ----------
@router.get("/seller/orders", response_model=list[SellerOrderSummaryResponse])
def list_my_seller_orders(
    item_status: ItemStatus | None = Query(default=None, alias="status"),
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[SellerOrderSummaryResponse]:
    profile = _require_seller_profile(db, user)
    return fulfilment_service.list_seller_orders(db, seller_id=profile.id, item_status=item_status)


@router.get("/seller/orders/{order_id}", response_model=SellerOrderDetailResponse)
def get_my_seller_order(
    order_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerOrderDetailResponse:
    profile = _require_seller_profile(db, user)
    return fulfilment_service.get_seller_order_detail(db, order_id=order_id, seller_id=profile.id)


@router.post(
    "/seller/orders/{shipment_id}/transition",
    response_model=SellerOrderDetailResponse,
)
def transition_my_seller_shipment(
    shipment_id: str,
    payload: ShipmentTransitionRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> SellerOrderDetailResponse:
    profile = _require_seller_profile(db, user)
    target_status = payload.to or payload.status
    if target_status is None:
        raise ValidationAppError("Target shipment status ('to') is required.")
    updated_order = fulfilment_service.transition_shipment_status(
        db,
        shipment_id=shipment_id,
        to_status=target_status,
        tracking_ref=payload.tracking_ref,
        note=payload.note,
        actor_id=user.id,
        seller_id_scope=profile.id,
        is_admin=False,
        mailer=mailer,
    )
    return fulfilment_service._build_seller_order_detail(updated_order, profile.id)


@router.post(
    "/seller/orders/{order_id}/items/{item_id}/status",
    response_model=SellerOrderDetailResponse,
)
def transition_my_seller_order_item(
    order_id: str,
    item_id: str,
    payload: OrderItemTransitionRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> SellerOrderDetailResponse:
    profile = _require_seller_profile(db, user)
    updated_order = fulfilment_service.transition_order_item_status(
        db,
        order_id=order_id,
        item_id=item_id,
        data=payload,
        actor_id=user.id,
        seller_id_scope=profile.id,
        is_admin=False,
        mailer=mailer,
    )
    return fulfilment_service._build_seller_order_detail(updated_order, profile.id)


# ---------- Seller Payouts & Enquiries ----------
@router.get("/seller/payouts", response_model=list[PayoutResponse])
def list_my_payouts(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[PayoutResponse]:
    profile = _require_seller_profile(db, user)
    return payouts_service.list_seller_payouts(db, profile.id)


@router.get("/seller/payout-method", response_model=SellerPayoutMethodResponse)
def get_my_payout_method(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerPayoutMethodResponse:
    profile = _require_seller_profile(db, user)
    return sellers_service.get_seller_payout_method(profile)


@router.put("/seller/payout-method", response_model=SellerPayoutMethodResponse)
def update_my_payout_method(
    payload: SellerPayoutMethodRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerPayoutMethodResponse:
    profile = _require_seller_profile(db, user)
    return sellers_service.update_seller_payout_method(db, seller=profile, data=payload)


@router.get("/seller/payout-accounts", response_model=list[SellerPayoutAccountResponse])
def list_my_payout_accounts(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[SellerPayoutAccountResponse]:
    profile = _require_seller_profile(db, user)
    return sellers_service.list_seller_payout_accounts(profile)


@router.post(
    "/seller/payout-accounts",
    response_model=SellerPayoutAccountResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_my_payout_account(
    payload: SellerPayoutMethodRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerPayoutAccountResponse:
    profile = _require_seller_profile(db, user)
    return sellers_service.add_seller_payout_account(db, seller=profile, data=payload)


@router.post(
    "/seller/payout-accounts/{account_id}/default",
    response_model=list[SellerPayoutAccountResponse],
)
def set_default_my_payout_account(
    account_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[SellerPayoutAccountResponse]:
    profile = _require_seller_profile(db, user)
    return sellers_service.set_default_seller_payout_account(
        db, seller=profile, account_id=account_id
    )


@router.delete(
    "/seller/payout-accounts/{account_id}",
    response_model=list[SellerPayoutAccountResponse],
)
def delete_my_payout_account(
    account_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[SellerPayoutAccountResponse]:
    profile = _require_seller_profile(db, user)
    return sellers_service.delete_seller_payout_account(db, seller=profile, account_id=account_id)


@router.get("/seller/enquiries", response_model=list[SellerEnquiryItemResponse])
def list_my_enquiries(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[SellerEnquiryItemResponse]:
    profile = _require_seller_profile(db, user)
    return enquiries_service.list_seller_enquiries(db, profile.id)


@router.post(
    "/seller/enquiries/{enquiry_id}/reply",
    response_model=SellerEnquiryItemResponse,
)
def reply_my_enquiry(
    enquiry_id: str,
    payload: SellerEnquiryReplyRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> SellerEnquiryItemResponse:
    profile = _require_seller_profile(db, user)
    return enquiries_service.reply_to_seller_enquiry(
        db,
        enquiry_id=enquiry_id,
        seller=profile,
        reply_text=payload.reply,
        mailer=mailer,
    )


@router.post(
    "/seller/enquiries/{enquiry_id}/close",
    response_model=SellerEnquiryItemResponse,
)
def close_my_enquiry(
    enquiry_id: str,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerEnquiryItemResponse:
    profile = _require_seller_profile(db, user)
    return enquiries_service.close_seller_enquiry(
        db,
        enquiry_id=enquiry_id,
        seller_id=profile.id,
    )


# ---------- Seller Reviews & Performance ----------
@router.get("/seller/reviews", response_model=list[PublicReviewItemResponse])
def list_my_shop_reviews(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> list[PublicReviewItemResponse]:
    profile = _require_seller_profile(db, user)
    return reviews_service.list_seller_reviews(db, profile.id)


@router.post(
    "/seller/reviews/{review_id}/reply",
    response_model=PublicReviewItemResponse,
)
def reply_my_shop_review(
    review_id: str,
    payload: SellerReviewReplyRequest,
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> PublicReviewItemResponse:
    profile = _require_seller_profile(db, user)
    return reviews_service.reply_to_review_as_seller(
        db,
        review_id=review_id,
        seller=profile,
        data=payload,
    )


@router.get("/seller/performance", response_model=SellerPerformanceResponse)
def get_my_seller_performance(
    user: User = Depends(require_seller_role),
    db: Session = Depends(get_db),
) -> SellerPerformanceResponse:
    profile = _require_seller_profile(db, user)
    return rankings_service.get_seller_performance(db, profile)

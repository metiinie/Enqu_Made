from typing import Annotated

from fastapi import APIRouter, Body, Depends, Response, status
from pydantic import Field, StrictInt
from sqlalchemy.orm import Session

from app.auth.guards import require_user
from app.auth.sessions import clear_session_cookie
from app.db.session import get_db
from app.models.enums import RefundReason
from app.models.user import User
from app.schemas.auth import AuthUserResponse
from app.schemas.base import CamelModel
from app.schemas.catalogue import PublicProductSummary
from app.schemas.fulfilment import CustomerRefundCreateRequest, RefundResponse
from app.schemas.orders import (
    AddressCreateRequest,
    AddressResponse,
    AddressUpdateRequest,
    OrderDetailResponse,
    OrderSummaryResponse,
)
from app.schemas.trust import PublicReviewItemResponse
from app.services import addresses as addresses_service
from app.services import auth as auth_service
from app.services import orders as orders_service
from app.services import products as products_service
from app.services import refunds as refunds_service
from app.services import reviews as reviews_service
from app.services import users as users_service
from app.services import wishlist as wishlist_service

router = APIRouter(prefix="/account", tags=["account"])
wishlist_router = APIRouter(prefix="/wishlist", tags=["wishlist"])


@router.get("/wishlist", response_model=list[PublicProductSummary])
@wishlist_router.get("", response_model=list[PublicProductSummary])
def get_my_wishlist(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[PublicProductSummary]:
    rows = wishlist_service.list_wishlist_products(db, user.id)
    ratings = products_service.get_product_rating_map(db, [r.id for r in rows])
    commission_bps = products_service.get_commission_bps(db)
    return [
        products_service.to_public_product_summary(
            r, commission_bps=commission_bps, rating_stats=ratings.get(r.id)
        )
        for r in rows
    ]


@router.post("/wishlist/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
@router.put("/wishlist/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
@wishlist_router.put("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
@wishlist_router.post("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def save_wishlist_item(
    product_id: str,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    wishlist_service.add_to_wishlist(db, user_id=user.id, product_id=product_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/wishlist/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
@wishlist_router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_wishlist_item(
    product_id: str,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    wishlist_service.remove_from_wishlist(db, user_id=user.id, product_id=product_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Addresses ----------
@router.get("/addresses", response_model=list[AddressResponse])
def list_my_addresses(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[AddressResponse]:
    rows = addresses_service.list_user_addresses(db, user.id)
    return [AddressResponse.model_validate(r) for r in rows]


@router.post(
    "/addresses",
    response_model=AddressResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_my_address(
    payload: AddressCreateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> AddressResponse:
    created = addresses_service.create_user_address(db, user_id=user.id, data=payload)
    return AddressResponse.model_validate(created)


@router.patch("/addresses/{address_id}", response_model=AddressResponse)
def update_my_address(
    address_id: str,
    payload: AddressUpdateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> AddressResponse:
    updated = addresses_service.update_user_address(
        db, address_id=address_id, user_id=user.id, data=payload
    )
    return AddressResponse.model_validate(updated)


@router.delete("/addresses/{address_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_address(
    address_id: str,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    addresses_service.delete_user_address(db, address_id=address_id, user_id=user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Customer Orders ----------
@router.get("/orders", response_model=list[OrderSummaryResponse])
def list_my_orders(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[OrderSummaryResponse]:
    return orders_service.list_customer_orders(db, user.id)


@router.get("/orders/{order_id}", response_model=OrderDetailResponse)
def get_my_order(
    order_id: str,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> OrderDetailResponse:
    return orders_service.get_customer_order(db, order_id=order_id, customer_id=user.id)


@router.post("/orders/{order_id}/cancel", response_model=OrderDetailResponse)
def cancel_my_order(
    order_id: str,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> OrderDetailResponse:
    return orders_service.cancel_unpaid_customer_order(db, order_id=order_id, customer_id=user.id)


class ItemRefundRequestPayload(CamelModel):
    amount_minor: StrictInt | None = Field(default=None, ge=1)
    reason_code: RefundReason = RefundReason.OTHER
    reason: str | None = Field(default=None, max_length=1000)
    note: str | None = Field(default=None, max_length=1000)


@router.post(
    "/orders/{order_id}/items/{item_id}/refund-request",
    response_model=RefundResponse,
    status_code=status.HTTP_201_CREATED,
)
def request_my_order_item_refund(
    order_id: str,
    item_id: str,
    payload: ItemRefundRequestPayload,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> RefundResponse:
    return refunds_service.request_customer_refund(
        db,
        order_id=order_id,
        customer_id=user.id,
        data=CustomerRefundCreateRequest(
            order_item_id=item_id,
            amount_minor=payload.amount_minor,
            reason_code=payload.reason_code,
            reason=payload.reason,
            note=payload.note,
        ),
    )


@router.post(
    "/orders/{order_id}/refunds",
    response_model=RefundResponse,
    status_code=status.HTTP_201_CREATED,
)
def request_my_order_refund(
    order_id: str,
    payload: CustomerRefundCreateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> RefundResponse:
    return refunds_service.request_customer_refund(
        db,
        order_id=order_id,
        customer_id=user.id,
        data=payload,
    )


# ---------- Customer Reviews & Profile ----------
@router.get("/reviews", response_model=list[PublicReviewItemResponse])
def list_my_reviews(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> list[PublicReviewItemResponse]:
    return reviews_service.list_customer_reviews(db, user.id)


class AccountProfileUpdateRequest(CamelModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=32)


@router.get("/profile", response_model=AuthUserResponse)
def get_my_profile(user: User = Depends(require_user)) -> AuthUserResponse:
    return auth_service.to_auth_user_response(user)


@router.patch("/profile", response_model=AuthUserResponse)
def update_my_profile(
    payload: AccountProfileUpdateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> AuthUserResponse:
    updated = users_service.update_own_profile(
        db,
        user=user,
        name=payload.name,
        phone=payload.phone,
    )
    return auth_service.to_auth_user_response(updated)


class AccountDeleteRequest(CamelModel):
    password: str = Field(min_length=1, max_length=200)


class AccountDeleteOptionalRequest(CamelModel):
    password: str | None = Field(default=None, min_length=1, max_length=200)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account_v2(
    payload: Annotated[AccountDeleteOptionalRequest | None, Body()] = None,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    users_service.anonymise_and_deactivate_account(
        db,
        user=user,
        current_password=payload.password if payload is not None else None,
        require_password=False,
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response)
    return response


@router.post("/delete", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    payload: AccountDeleteRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    users_service.anonymise_and_deactivate_account(
        db,
        user=user,
        current_password=payload.password,
        require_password=True,
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_session_cookie(response)
    return response

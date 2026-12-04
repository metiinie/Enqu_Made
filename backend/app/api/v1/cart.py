from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.auth.csrf import verify_csrf
from app.auth.guards import require_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.orders import (
    CartItemUpdateRequest,
    CartMergeRequest,
    CartQuoteRequest,
    CartResponse,
)
from app.services import cart as cart_service

router = APIRouter(prefix="/cart", tags=["cart"])


@router.get("", response_model=CartResponse)
def get_my_cart(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return cart_service.get_user_cart(db, user.id)


@router.put("/items/{product_id}", response_model=CartResponse)
def upsert_cart_item(
    product_id: str,
    payload: CartItemUpdateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return cart_service.set_cart_item_quantity(
        db, user_id=user.id, product_id=product_id, quantity=payload.quantity
    )


@router.delete("/items/{product_id}", response_model=CartResponse)
def remove_cart_item(
    product_id: str,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return cart_service.set_cart_item_quantity(
        db, user_id=user.id, product_id=product_id, quantity=0
    )


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def clear_cart(
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> Response:
    cart_service.clear_user_cart(db, user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/merge", response_model=CartResponse)
def merge_cart(
    payload: CartMergeRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> CartResponse:
    return cart_service.merge_guest_cart(db, user_id=user.id, guest_items=payload.items)


@router.post("/quote", response_model=CartResponse)
def quote_guest_cart(
    payload: CartQuoteRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> CartResponse:
    verify_csrf(request)
    return cart_service.quote_guest_cart(db, payload.items)

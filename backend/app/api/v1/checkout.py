import sqlalchemy as sa
from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.auth.guards import assert_owns, require_user
from app.core.cache import cached_public_read
from app.core.config import get_settings
from app.core.errors import ForbiddenError, NotFoundError
from app.core.rate_limit import rate_limit
from app.db.session import get_db
from app.models.commerce import Payment
from app.models.enums import PaymentStatus
from app.models.user import User
from app.providers.mail import Mailer, get_mailer
from app.providers.payments import (
    PaymentProvider,
    get_payment_provider,
    mock_payment_provider,
)
from app.schemas.orders import (
    CanonicalCityResponse,
    CheckoutCreatedResponse,
    CheckoutQuoteRequest,
    CheckoutQuoteResponse,
    CheckoutSubmitRequest,
    DeliveryZoneResponse,
    MockPaymentSimulateRequest,
    OrderDetailResponse,
    VerifyPaymentRequest,
)
from app.services import addresses as addresses_service
from app.services import orders as orders_service
from app.services import payments as payments_service

router = APIRouter(tags=["checkout"])


@router.get("/delivery-zones", response_model=list[DeliveryZoneResponse])
def get_active_delivery_zones(
    response: Response, db: Session = Depends(get_db)
) -> list[DeliveryZoneResponse]:
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=120"
    return cached_public_read(
        db,
        "checkout:delivery-zones",
        lambda: [
            DeliveryZoneResponse.model_validate(z)
            for z in addresses_service.list_active_delivery_zones(db)
        ],
        ttl_seconds=30.0,
    )


@router.get("/cities", response_model=list[CanonicalCityResponse])
def get_canonical_cities(
    response: Response, db: Session = Depends(get_db)
) -> list[CanonicalCityResponse]:
    response.headers["Cache-Control"] = "public, max-age=30, stale-while-revalidate=120"
    return cached_public_read(
        db,
        "checkout:cities",
        lambda: addresses_service.list_canonical_cities_with_zones(db),
        ttl_seconds=30.0,
    )


@router.post("/checkout/quote", response_model=CheckoutQuoteResponse)
def get_checkout_quote(
    payload: CheckoutQuoteRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
) -> CheckoutQuoteResponse:
    return orders_service.quote_checkout(db, user_id=user.id, address_id=payload.address_id)


@router.post(
    "/checkout",
    response_model=CheckoutCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(rate_limit("checkout.submit", limit=15, window_seconds=300, key_by_user=True))
    ],
)
def submit_checkout(
    payload: CheckoutSubmitRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
) -> CheckoutCreatedResponse:
    return orders_service.create_checkout_order(
        db,
        user=user,
        data=payload,
        payment_provider=payment_provider,
    )


@router.post("/checkout/verify", response_model=OrderDetailResponse)
def verify_checkout_payment(
    payload: VerifyPaymentRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
    mailer: Mailer = Depends(get_mailer),
) -> OrderDetailResponse:
    cleaned_tx = payload.tx_ref.strip()
    payment = db.execute(
        sa.select(Payment).where(Payment.tx_ref == cleaned_tx)
    ).scalar_one_or_none()
    if payment is None:
        raise NotFoundError("Payment reference not found.")
    assert_owns(payment.order.customer_id, user.id, "order")
    if (
        payment.provider == "mock"
        and payment_provider is mock_payment_provider
        and payment.status in {PaymentStatus.INITIATED, PaymentStatus.PENDING}
    ):
        mock_payment_provider.ensure_pending_record(
            payment.tx_ref,
            order_id=payment.order_id,
            amount_minor=payment.amount_minor,
            currency=payment.currency,
            provider_ref=payment.provider_ref,
        )
    return payments_service.confirm_payment(
        db,
        tx_ref=cleaned_tx,
        provider=payment_provider,
        mailer=mailer,
    )


@router.post("/checkout/mock-complete", response_model=OrderDetailResponse)
def simulate_mock_payment(
    payload: MockPaymentSimulateRequest,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> OrderDetailResponse:
    settings = get_settings()
    is_prod = settings.app_env.strip().lower() == "production"
    if (
        is_prod and not settings.allow_mock_payment_in_production
    ) or settings.payment_provider.strip().lower() != "mock":
        raise ForbiddenError("Mock payment simulation is disabled.")
    cleaned_tx = payload.tx_ref.strip()
    payment = db.execute(
        sa.select(Payment).where(Payment.tx_ref == cleaned_tx)
    ).scalar_one_or_none()
    if payment is None:
        raise NotFoundError("Payment reference not found.")
    assert_owns(payment.order.customer_id, user.id, "order")

    mock_payment_provider.ensure_pending_record(
        cleaned_tx,
        order_id=payment.order_id,
        amount_minor=payment.amount_minor,
        currency=payment.currency,
        provider_ref=payment.provider_ref,
    )
    mock_payment_provider.set_mock_outcome(
        cleaned_tx,
        status=payload.outcome,
    )
    return payments_service.confirm_payment(
        db,
        tx_ref=cleaned_tx,
        provider=mock_payment_provider,
        mailer=mailer,
    )

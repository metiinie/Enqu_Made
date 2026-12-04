from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.errors import UnauthorizedError
from app.db.session import get_db
from app.providers.mail import Mailer, get_mailer
from app.providers.payments import get_payment_provider_by_name
from app.schemas.base import CamelModel
from app.services import payments as payments_service

router = APIRouter(prefix="/payments/webhook", tags=["webhooks"])


class WebhookAckResponse(CamelModel):
    ok: bool = True
    order_status: str


@router.post("/{provider_name}", response_model=WebhookAckResponse)
async def handle_payment_webhook(
    provider_name: str,
    request: Request,
    db: Session = Depends(get_db),
    mailer: Mailer = Depends(get_mailer),
) -> WebhookAckResponse:
    provider = get_payment_provider_by_name(provider_name)
    raw_body = await request.body()
    parsed = provider.parse_webhook(dict(request.headers), raw_body)
    if not parsed.signature_valid:
        raise UnauthorizedError("Invalid webhook signature.", code="UNAUTHENTICATED")

    confirmed = payments_service.confirm_payment(
        db,
        tx_ref=parsed.tx_ref,
        provider=provider,
        mailer=mailer,
        expected_provider=provider.name,
    )
    return WebhookAckResponse(ok=True, order_status=confirmed.status.value)

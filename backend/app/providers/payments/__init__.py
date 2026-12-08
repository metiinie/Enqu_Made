from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.providers.payments.chapa import ChapaPaymentProvider, chapa_payment_provider
from app.providers.payments.mock import MockPaymentProvider, mock_payment_provider
from app.providers.payments.types import (
    CheckoutInput,
    CheckoutResult,
    PaymentProvider,
    VerifyResult,
    WebhookParseResult,
)


def get_payment_provider() -> PaymentProvider:
    return get_payment_provider_by_name(get_settings().payment_provider)


def get_payment_provider_by_name(provider_name: str) -> PaymentProvider:
    normalized = provider_name.strip().lower()
    if normalized == "mock":
        return mock_payment_provider
    if normalized == "chapa":
        return chapa_payment_provider
    raise NotFoundError(f"Unknown payment provider '{provider_name}'.")


__all__ = [
    "ChapaPaymentProvider",
    "CheckoutInput",
    "CheckoutResult",
    "MockPaymentProvider",
    "PaymentProvider",
    "VerifyResult",
    "WebhookParseResult",
    "chapa_payment_provider",
    "get_payment_provider",
    "get_payment_provider_by_name",
    "mock_payment_provider",
]

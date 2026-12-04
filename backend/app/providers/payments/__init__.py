from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.providers.payments.mock import MockPaymentProvider, mock_payment_provider
from app.providers.payments.types import (
    CheckoutInput,
    CheckoutResult,
    PaymentProvider,
    VerifyResult,
    WebhookParseResult,
)


def get_payment_provider() -> PaymentProvider:
    name = get_settings().payment_provider.strip().lower()
    if name == "mock":
        return mock_payment_provider
    raise NotFoundError(f"Payment provider '{name}' is not configured.")


def get_payment_provider_by_name(provider_name: str) -> PaymentProvider:
    normalized = provider_name.strip().lower()
    if normalized == "mock":
        return mock_payment_provider
    raise NotFoundError(f"Unknown payment provider '{provider_name}'.")


__all__ = [
    "CheckoutInput",
    "CheckoutResult",
    "MockPaymentProvider",
    "PaymentProvider",
    "VerifyResult",
    "WebhookParseResult",
    "get_payment_provider",
    "get_payment_provider_by_name",
    "mock_payment_provider",
]

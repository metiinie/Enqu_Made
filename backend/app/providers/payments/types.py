from typing import Any, Literal, Protocol

from pydantic import BaseModel


class CheckoutInput(BaseModel):
    order_id: str
    tx_ref: str
    amount_minor: int
    currency: Literal["ETB"] = "ETB"
    customer_name: str
    customer_email: str | None = None
    customer_phone: str | None = None
    return_url: str
    webhook_url: str


class CheckoutResult(BaseModel):
    checkout_url: str
    provider_ref: str | None = None


class VerifyResult(BaseModel):
    status: Literal["SUCCESS", "FAILED", "PENDING"]
    amount_minor: int
    currency: str
    provider_ref: str
    raw: dict[str, Any]


class WebhookParseResult(BaseModel):
    tx_ref: str
    signature_valid: bool


class PaymentProvider(Protocol):
    name: str

    def create_checkout(self, data: CheckoutInput) -> CheckoutResult: ...

    def verify(self, tx_ref: str) -> VerifyResult: ...

    def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult: ...

    def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, Any]]: ...

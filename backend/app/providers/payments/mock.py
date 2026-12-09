"""Mock payment provider for local development, CI, and E2E testing.

Simulates hosted checkout, server-to-server verification, HMAC-signed webhooks,
and refunds without trusting client redirects.
"""

import hashlib
import hmac
import json
from dataclasses import dataclass
from threading import Lock
from typing import Any, Literal
from urllib.parse import urlencode

from app.core.config import get_settings
from app.providers.payments.types import (
    CheckoutInput,
    CheckoutResult,
    VerifyResult,
    WebhookParseResult,
)

MockOutcome = Literal["SUCCESS", "FAILED", "PENDING"]


@dataclass
class MockPaymentRecord:
    tx_ref: str
    order_id: str
    amount_minor: int
    currency: str
    status: MockOutcome = "PENDING"
    override_amount_minor: int | None = None
    override_currency: str | None = None
    provider_ref: str = ""


class MockPaymentProvider:
    name: str = "mock"

    def __init__(self) -> None:
        self._records: dict[str, MockPaymentRecord] = {}
        self._lock = Lock()

    def _webhook_secret(self) -> bytes:
        secret = get_settings().payment_webhook_secret or get_settings().secret_key
        return secret.encode("utf-8")

    def sign_webhook_payload(self, body: bytes) -> str:
        return hmac.new(self._webhook_secret(), body, hashlib.sha256).hexdigest()

    def create_checkout(self, data: CheckoutInput) -> CheckoutResult:
        provider_ref = f"mock_ref_{data.tx_ref}"
        with self._lock:
            self._records[data.tx_ref] = MockPaymentRecord(
                tx_ref=data.tx_ref,
                order_id=data.order_id,
                amount_minor=data.amount_minor,
                currency=data.currency,
                status="PENDING",
                provider_ref=provider_ref,
            )
        sep = "&" if "?" in data.return_url else "?"
        qs = urlencode({"txRef": data.tx_ref, "provider": self.name})
        return CheckoutResult(
            checkout_url=f"{data.return_url}{sep}{qs}",
            provider_ref=provider_ref,
        )

    def ensure_pending_record(
        self,
        tx_ref: str,
        *,
        order_id: str,
        amount_minor: int,
        currency: str = "ETB",
        provider_ref: str | None = None,
    ) -> None:
        """Hydrate an in-memory PENDING record from DB Payment after a process restart."""
        with self._lock:
            if tx_ref not in self._records:
                self._records[tx_ref] = MockPaymentRecord(
                    tx_ref=tx_ref,
                    order_id=order_id,
                    amount_minor=amount_minor,
                    currency=currency,
                    status="PENDING",
                    provider_ref=provider_ref or f"mock_ref_{tx_ref}",
                )

    def set_mock_outcome(
        self,
        tx_ref: str,
        *,
        status: MockOutcome,
        amount_minor: int | None = None,
        currency: str | None = None,
        provider_ref: str | None = None,
    ) -> None:
        with self._lock:
            rec = self._records.get(tx_ref)
            if rec is None:
                rec = MockPaymentRecord(
                    tx_ref=tx_ref,
                    order_id="unknown",
                    amount_minor=amount_minor or 0,
                    currency=currency or "ETB",
                    provider_ref=provider_ref or f"mock_ref_{tx_ref}",
                )
                self._records[tx_ref] = rec
            rec.status = status
            if amount_minor is not None:
                rec.override_amount_minor = amount_minor
            if currency is not None:
                rec.override_currency = currency
            if provider_ref is not None:
                rec.provider_ref = provider_ref

    def verify(self, tx_ref: str) -> VerifyResult:
        with self._lock:
            rec = self._records.get(tx_ref)
            if rec is None:
                return VerifyResult(
                    status="FAILED",
                    amount_minor=0,
                    currency="ETB",
                    provider_ref=f"unknown_{tx_ref}",
                    raw={"txRef": tx_ref, "reason": "not_found"},
                )
            reported_amount = (
                rec.override_amount_minor
                if rec.override_amount_minor is not None
                else rec.amount_minor
            )
            reported_currency = (
                rec.override_currency if rec.override_currency is not None else rec.currency
            )
            return VerifyResult(
                status=rec.status,
                amount_minor=reported_amount,
                currency=reported_currency,
                provider_ref=rec.provider_ref,
                raw={
                    "txRef": rec.tx_ref,
                    "providerRef": rec.provider_ref,
                    "status": rec.status,
                    "amountMinor": reported_amount,
                    "currency": reported_currency,
                },
            )

    def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult:
        lowered = {k.lower(): v for k, v in headers.items()}
        provided_sig = lowered.get("x-mock-signature", "")
        expected_sig = self.sign_webhook_payload(body)
        sig_valid = bool(provided_sig) and hmac.compare_digest(provided_sig, expected_sig)
        try:
            payload = json.loads(body.decode("utf-8"))
            tx_ref = str(payload.get("txRef", "")).strip()
        except Exception:
            tx_ref = ""
            sig_valid = False
        return WebhookParseResult(tx_ref=tx_ref, signature_valid=sig_valid and bool(tx_ref))

    def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, Any]]:
        return True, {
            "provider": self.name,
            "providerRef": provider_ref,
            "refundedMinor": amount_minor,
            "status": "PROCESSED",
        }

    def clear(self) -> None:
        with self._lock:
            self._records.clear()


mock_payment_provider = MockPaymentProvider()

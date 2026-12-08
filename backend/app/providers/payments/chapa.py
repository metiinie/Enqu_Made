"""Chapa payment gateway adapter (`PaymentProvider`, `docs/ARCHITECTURE.md` §5)."""

import hashlib
import hmac
import json
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Literal
from urllib.parse import urlencode

import httpx

from app.core.config import get_settings
from app.core.exceptions import AppError, ValidationAppError
from app.providers.payments.types import (
    CheckoutInput,
    CheckoutResult,
    VerifyResult,
    WebhookParseResult,
)

_CHAPA_BASE_URL = "https://api.chapa.co"


def _minor_to_etb_str(amount_minor: int) -> str:
    if amount_minor <= 0:
        raise ValidationAppError("Payment amount must be positive.")
    return f"{amount_minor // 100}.{amount_minor % 100:02d}"


def _etb_to_minor(raw_amount: Any) -> int:
    try:
        dec = Decimal(str(raw_amount).strip())
    except (InvalidOperation, ValueError) as exc:
        raise ValidationAppError("Invalid payment amount returned by Chapa.") from exc
    return int((dec * 100).to_integral_value(rounding=ROUND_HALF_UP))


def _split_customer_name(full_name: str) -> tuple[str, str]:
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return "Enku", "Customer"
    if len(parts) == 1:
        return parts[0], "Customer"
    return parts[0], " ".join(parts[1:])


class ChapaPaymentProvider:
    """Chapa hosted checkout, server-to-server verification, HMAC webhook, and refund adapter."""

    name: str = "chapa"

    def __init__(self, *, transport: httpx.BaseTransport | None = None) -> None:
        self._transport = transport

    def _secret_key(self) -> str:
        secret = get_settings().payment_provider_secret.strip()
        if not secret:
            raise RuntimeError("PAYMENT_PROVIDER_SECRET is required for Chapa payments.")
        return secret

    def _webhook_secret(self) -> str:
        return get_settings().payment_webhook_secret.strip()

    def create_checkout(self, data: CheckoutInput) -> CheckoutResult:
        secret = self._secret_key()
        first_name, last_name = _split_customer_name(data.customer_name)
        sep = "&" if "?" in data.return_url else "?"
        qs = urlencode({"txRef": data.tx_ref, "provider": self.name})

        payload: dict[str, Any] = {
            "amount": _minor_to_etb_str(data.amount_minor),
            "currency": data.currency,
            "tx_ref": data.tx_ref,
            "first_name": first_name,
            "last_name": last_name,
            "callback_url": data.webhook_url,
            "return_url": f"{data.return_url}{sep}{qs}",
        }
        if data.customer_email:
            payload["email"] = data.customer_email
        if data.customer_phone:
            payload["phone_number"] = data.customer_phone

        with httpx.Client(timeout=15.0, transport=self._transport) as client:
            response = client.post(
                f"{_CHAPA_BASE_URL}/v1/transaction/initialize",
                headers={
                    "Authorization": f"Bearer {secret}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )

        try:
            body = response.json()
        except ValueError as exc:
            raise AppError(
                "Invalid response from Chapa checkout initialize.",
                code="PAYMENT_PROVIDER_ERROR",
                status_code=502,
            ) from exc

        inner = body.get("data") if isinstance(body, dict) else None
        checkout_url = inner.get("checkout_url") if isinstance(inner, dict) else None
        if response.status_code >= 400 or not isinstance(checkout_url, str) or not checkout_url:
            raise AppError(
                "Chapa payment initialization failed.",
                code="PAYMENT_PROVIDER_ERROR",
                status_code=502,
            )

        return CheckoutResult(checkout_url=checkout_url, provider_ref=data.tx_ref)

    def verify(self, tx_ref: str) -> VerifyResult:
        secret = self._secret_key()
        with httpx.Client(timeout=15.0, transport=self._transport) as client:
            response = client.get(
                f"{_CHAPA_BASE_URL}/v1/transaction/verify/{tx_ref}",
                headers={"Authorization": f"Bearer {secret}"},
            )

        try:
            body: dict[str, Any] = response.json()
        except ValueError as exc:
            raise AppError(
                "Invalid response from Chapa verify API.",
                code="PAYMENT_PROVIDER_ERROR",
                status_code=502,
            ) from exc

        if response.status_code >= 400 or not isinstance(body, dict):
            return VerifyResult(
                status="PENDING",
                amount_minor=0,
                currency="ETB",
                provider_ref=tx_ref,
                raw=body if isinstance(body, dict) else {"statusCode": response.status_code},
            )

        inner = body.get("data")
        if not isinstance(inner, dict):
            return VerifyResult(
                status="PENDING",
                amount_minor=0,
                currency="ETB",
                provider_ref=tx_ref,
                raw=body,
            )

        raw_status = str(inner.get("status") or "").strip().lower()
        mapped: Literal["SUCCESS", "FAILED", "PENDING"]
        if raw_status == "success":
            mapped = "SUCCESS"
        elif raw_status in {"failed", "cancelled", "reversed"}:
            mapped = "FAILED"
        else:
            mapped = "PENDING"

        amount_minor = (
            _etb_to_minor(inner.get("amount", 0)) if inner.get("amount") is not None else 0
        )
        currency = str(inner.get("currency") or "ETB").upper()
        provider_ref = str(inner.get("reference") or inner.get("tx_ref") or tx_ref)

        return VerifyResult(
            status=mapped,
            amount_minor=amount_minor,
            currency=currency,
            provider_ref=provider_ref,
            raw=body,
        )

    def parse_webhook(self, headers: dict[str, str], body: bytes) -> WebhookParseResult:
        normalized_headers = {k.lower(): v.strip() for k, v in headers.items()}
        provided_sig = normalized_headers.get("chapa-signature") or normalized_headers.get(
            "x-chapa-signature"
        )
        webhook_secret = self._webhook_secret()
        sig_valid = False
        if provided_sig and webhook_secret:
            expected_sig = hmac.new(
                webhook_secret.encode("utf-8"), body, hashlib.sha256
            ).hexdigest()
            sig_valid = hmac.compare_digest(provided_sig.lower(), expected_sig.lower())

        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValidationAppError("Invalid JSON webhook payload.") from exc

        tx_ref = ""
        if isinstance(payload, dict):
            tx_ref = str(payload.get("tx_ref") or payload.get("trx_ref") or "").strip()
        if not tx_ref:
            raise ValidationAppError("Webhook payload missing tx_ref.")

        return WebhookParseResult(tx_ref=tx_ref, signature_valid=sig_valid)

    def refund(self, provider_ref: str, amount_minor: int) -> tuple[bool, dict[str, Any]]:
        secret = self._secret_key()
        try:
            with httpx.Client(timeout=15.0, transport=self._transport) as client:
                response = client.post(
                    f"{_CHAPA_BASE_URL}/v1/refund/{provider_ref}",
                    headers={
                        "Authorization": f"Bearer {secret}",
                        "Content-Type": "application/json",
                    },
                    json={"amount": _minor_to_etb_str(amount_minor), "currency": "ETB"},
                )
            body = response.json()
            if (
                response.status_code < 400
                and isinstance(body, dict)
                and body.get("status") == "success"
            ):
                return True, body
            return False, body if isinstance(body, dict) else {"statusCode": response.status_code}
        except Exception as exc:
            return False, {"error": str(exc)}


chapa_payment_provider = ChapaPaymentProvider()

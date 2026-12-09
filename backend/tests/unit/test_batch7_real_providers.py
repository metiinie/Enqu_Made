"""Fail-before / pass-after tests for Batch 7 real provider adapters (Chapa, Resend, Cloudinary)."""

import hashlib
import hmac
import json

import httpx
import pytest

from app.core.config import AppSettings, get_settings
from app.main import validate_production_config
from app.providers.mail import get_mailer
from app.providers.payments import get_payment_provider, get_payment_provider_by_name
from app.providers.payments.types import CheckoutInput
from app.providers.storage import get_storage


def test_provider_factories_select_real_adapters_by_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Critical #1: provider factories must resolve chapa, resend, and cloudinary."""
    monkeypatch.setenv("PAYMENT_PROVIDER", "chapa")
    monkeypatch.setenv("PAYMENT_PROVIDER_SECRET", "CHASECK_TEST-secret-key")
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "chapa-webhook-secret-key")
    monkeypatch.setenv("MAIL_PROVIDER", "resend")
    monkeypatch.setenv("RESEND_API_KEY", "re_test_123456")
    monkeypatch.setenv("STORAGE_PROVIDER", "cloudinary")
    monkeypatch.setenv("STORAGE_CLOUD_NAME", "enkumade-test")
    monkeypatch.setenv("STORAGE_API_KEY", "1234567890")
    monkeypatch.setenv("STORAGE_API_SECRET", "cloudinary-secret-xyz")
    get_settings.cache_clear()
    try:
        pay = get_payment_provider()
        assert pay.name == "chapa"
        assert get_payment_provider_by_name("chapa").name == "chapa"
        mailer = get_mailer()
        assert type(mailer).__name__ == "ResendMailer"
        storage = get_storage()
        assert type(storage).__name__ == "CloudinaryStorageAdapter"
    finally:
        get_settings.cache_clear()


def test_production_config_requires_provider_credentials() -> None:
    """Production startup guard must enforce credentials for configured real providers."""
    with pytest.raises(RuntimeError):
        validate_production_config(
            AppSettings(
                app_env="production",
                secret_key="prod-secret-key-long-1234",
                cron_secret="prod-cron-secret-long-1234",
                encryption_key="prod-enc-key-long-1234",
                payment_provider="chapa",
            )
        )
    with pytest.raises(RuntimeError):
        validate_production_config(
            AppSettings(
                app_env="production",
                secret_key="prod-secret-key-long-1234",
                cron_secret="prod-cron-secret-long-1234",
                encryption_key="prod-enc-key-long-1234",
                payment_provider="chapa",
                payment_provider_secret="sec",
                payment_webhook_secret="wh",
                mail_provider="resend",
            )
        )
    with pytest.raises(RuntimeError):
        validate_production_config(
            AppSettings(
                app_env="production",
                secret_key="prod-secret-key-long-1234",
                cron_secret="prod-cron-secret-long-1234",
                encryption_key="prod-enc-key-long-1234",
                payment_provider="chapa",
                payment_provider_secret="sec",
                payment_webhook_secret="wh",
                mail_provider="resend",
                resend_api_key="re_123",
                storage_provider="cloudinary",
            )
        )


def test_chapa_adapter_checkout_verify_webhook_and_refund(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ChapaPaymentProvider handles initialize, integer-santim verify, HMAC webhook, & refund."""
    from app.providers.payments.chapa import ChapaPaymentProvider

    monkeypatch.setenv("PAYMENT_PROVIDER_SECRET", "CHASECK_TEST-abc")
    monkeypatch.setenv("PAYMENT_WEBHOOK_SECRET", "whsec-chapa-123")
    get_settings.cache_clear()

    seen: list[tuple[str, str, dict[str, object] | None]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body_json = json.loads(request.content.decode("utf-8")) if request.content else None
        seen.append((request.method, str(request.url), body_json))
        assert request.headers.get("authorization") == "Bearer CHASECK_TEST-abc"

        if request.url.path.endswith("/v1/transaction/initialize"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "data": {"checkout_url": "https://checkout.chapa.co/checkout/payment/abc"},
                },
            )
        if request.url.path.endswith("/v1/transaction/verify/tx-chapa-1"):
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "data": {
                        "tx_ref": "tx-chapa-1",
                        "reference": "AP123456",
                        "amount": "1250.50",
                        "currency": "ETB",
                        "status": "success",
                    },
                },
            )
        if request.url.path.endswith("/v1/refund/AP123456"):
            return httpx.Response(
                200,
                json={"status": "success", "message": "Refund processed", "data": {"id": "rf_1"}},
            )
        return httpx.Response(404, json={"status": "failed"})

    try:
        provider = ChapaPaymentProvider(transport=httpx.MockTransport(handler))
        checkout = provider.create_checkout(
            CheckoutInput(
                order_id="ord-1",
                tx_ref="tx-chapa-1",
                amount_minor=125050,
                customer_name="Abebe Kebede",
                customer_email="abebe@example.com",
                return_url="https://enkumade.et/checkout/result",
                webhook_url="https://enkumade.et/api/v1/payments/webhook/chapa",
            )
        )
        assert checkout.checkout_url == "https://checkout.chapa.co/checkout/payment/abc"
        assert seen[0][2] is not None
        assert seen[0][2]["amount"] == "1250.50"

        verified = provider.verify("tx-chapa-1")
        assert verified.status == "SUCCESS"
        assert verified.amount_minor == 125050
        assert verified.currency == "ETB"
        assert verified.provider_ref == "AP123456"

        raw_webhook = json.dumps({"tx_ref": "tx-chapa-1", "event": "charge.success"}).encode(
            "utf-8"
        )
        good_sig = hmac.new(b"whsec-chapa-123", raw_webhook, hashlib.sha256).hexdigest()
        parsed_ok = provider.parse_webhook({"Chapa-Signature": good_sig}, raw_webhook)
        assert parsed_ok.signature_valid is True
        assert parsed_ok.tx_ref == "tx-chapa-1"

        parsed_bad = provider.parse_webhook({"Chapa-Signature": "deadbeef"}, raw_webhook)
        assert parsed_bad.signature_valid is False

        ok_refund, refund_meta = provider.refund("AP123456", 50000)
        assert ok_refund is True
        assert refund_meta["status"] == "success"
    finally:
        get_settings.cache_clear()


def test_resend_mailer_and_cloudinary_storage_adapters(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """ResendMailer posts email JSON; CloudinaryStorageAdapter signs uploads & private read URLs."""
    from app.providers.mail.resend import ResendMailer
    from app.providers.storage.cloudinary import CloudinaryStorageAdapter

    monkeypatch.setenv("RESEND_API_KEY", "re_live_mock_key")
    monkeypatch.setenv("MAIL_FROM", "orders@enkumade.et")
    monkeypatch.setenv("STORAGE_CLOUD_NAME", "enkumade-cloud")
    monkeypatch.setenv("STORAGE_API_KEY", "99887766")
    monkeypatch.setenv("STORAGE_API_SECRET", "supersecret-cloudinary")
    get_settings.cache_clear()

    sent_payloads: list[dict[str, object]] = []

    def resend_handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("authorization") == "Bearer re_live_mock_key"
        sent_payloads.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(200, json={"id": "email_123"})

    try:
        mailer = ResendMailer(transport=httpx.MockTransport(resend_handler))
        mailer.send(
            to="buyer@example.com",
            subject="Order Confirmed",
            text_body="Thank you!",
            html_body="<p>Thank you!</p>",
        )
        assert len(sent_payloads) == 1
        assert sent_payloads[0]["from"] == "orders@enkumade.et"
        assert sent_payloads[0]["to"] == ["buyer@example.com"]

        storage = CloudinaryStorageAdapter()
        pub = storage.create_signed_upload(
            folder="products",
            content_type="image/jpeg",
            max_bytes=5_000_000,
            private=False,
        )
        assert pub.upload_url == "https://api.cloudinary.com/v1_1/enkumade-cloud/auto/upload"
        assert pub.file_key.startswith("products/")
        assert pub.public_url is not None
        assert "enkumade-cloud" in pub.public_url
        assert "signature" in pub.fields

        priv = storage.create_signed_upload(
            folder="seller-docs/user-1",
            content_type="application/pdf",
            max_bytes=10_000_000,
            private=True,
        )
        assert priv.upload_url == "https://api.cloudinary.com/v1_1/enkumade-cloud/raw/upload"
        assert priv.file_key.startswith("seller-docs/user-1/")
        assert priv.file_key.endswith(".pdf")
        assert priv.fields.get("public_id") == priv.file_key
        assert priv.public_url is None
        assert priv.fields.get("type") == "authenticated"
        signed_read = storage.create_signed_read_url(file_key=priv.file_key, expires_seconds=300)
        assert "enkumade-cloud/raw/download" in signed_read
        assert "signature=" in signed_read

        priv_img = storage.create_signed_upload(
            folder="seller-docs/user-1",
            content_type="image/jpeg",
            max_bytes=10_000_000,
            private=True,
        )
        assert priv_img.upload_url == "https://api.cloudinary.com/v1_1/enkumade-cloud/auto/upload"
        assert priv_img.file_key.endswith(".jpg")
        assert priv_img.fields.get("public_id") == priv_img.file_key[:-4]
        assert priv_img.public_url is None
        signed_img_read = storage.create_signed_read_url(
            file_key=priv_img.file_key, expires_seconds=300
        )
        assert "enkumade-cloud/image/download" in signed_img_read
        assert "format=jpg" in signed_img_read
        assert "signature=" in signed_img_read
    finally:
        get_settings.cache_clear()

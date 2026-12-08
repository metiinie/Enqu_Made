"""Resend transactional email adapter (`Mailer`, `docs/ARCHITECTURE.md` §11)."""

from typing import Any

import httpx

from app.core.config import get_settings

_RESEND_API_URL = "https://api.resend.com/emails"


class ResendMailer:
    """Delivers transactional emails via Resend's REST API."""

    def __init__(self, *, transport: httpx.BaseTransport | None = None) -> None:
        self._transport = transport

    def send(
        self,
        *,
        to: str,
        subject: str,
        text_body: str,
        html_body: str | None = None,
    ) -> None:
        settings = get_settings()
        api_key = settings.resend_api_key.strip()
        if not api_key:
            raise RuntimeError("RESEND_API_KEY is not configured.")
        sender = settings.mail_from.strip() or "noreply@enkumade.et"

        payload: dict[str, Any] = {
            "from": sender,
            "to": [to.strip()],
            "subject": subject,
            "text": text_body,
        }
        if html_body:
            payload["html"] = html_body

        with httpx.Client(timeout=10.0, transport=self._transport) as client:
            response = client.post(
                _RESEND_API_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
        if response.status_code >= 400:
            raise RuntimeError(f"Resend API error ({response.status_code}): {response.text[:300]}")


resend_mailer = ResendMailer()

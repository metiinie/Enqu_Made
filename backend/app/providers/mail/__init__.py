from app.core.config import get_settings
from app.core.exceptions import NotFoundError
from app.providers.mail.console import ConsoleMailer, SentEmail, console_mailer
from app.providers.mail.resend import ResendMailer, resend_mailer
from app.providers.mail.types import Mailer


def get_mailer() -> Mailer:
    name = get_settings().mail_provider.strip().lower()
    if name == "console":
        return console_mailer
    if name == "resend":
        return resend_mailer
    raise NotFoundError(f"Mail provider '{name}' is not configured.")


__all__ = [
    "ConsoleMailer",
    "Mailer",
    "ResendMailer",
    "SentEmail",
    "console_mailer",
    "get_mailer",
    "resend_mailer",
]

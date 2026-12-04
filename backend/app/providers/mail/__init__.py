from app.providers.mail.console import ConsoleMailer, SentEmail, console_mailer
from app.providers.mail.types import Mailer


def get_mailer() -> Mailer:
    return console_mailer


__all__ = ["ConsoleMailer", "Mailer", "SentEmail", "console_mailer", "get_mailer"]

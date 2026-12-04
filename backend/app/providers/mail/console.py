"""Development/test console mailer adapter."""

import logging
from dataclasses import dataclass

logger = logging.getLogger("enku.mail")


@dataclass(frozen=True, slots=True)
class SentEmail:
    to: str
    subject: str
    text_body: str
    html_body: str | None = None


class ConsoleMailer:
    def __init__(self) -> None:
        self.outbox: list[SentEmail] = []

    def send(self, *, to: str, subject: str, text_body: str, html_body: str | None = None) -> None:
        self.outbox.append(
            SentEmail(to=to, subject=subject, text_body=text_body, html_body=html_body)
        )
        logger.info("ConsoleMailer queued email subject=%r", subject)

    def clear(self) -> None:
        self.outbox.clear()


console_mailer = ConsoleMailer()

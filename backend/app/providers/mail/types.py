from typing import Protocol


class Mailer(Protocol):
    def send(
        self, *, to: str, subject: str, text_body: str, html_body: str | None = None
    ) -> None: ...

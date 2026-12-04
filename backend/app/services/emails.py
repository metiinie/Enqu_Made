"""Transactional Email Outbox service (`email_outbox`, `docs/ARCHITECTURE.md` §11 & AT-24).

Business transactions enqueue `EmailOutbox` rows via `enqueue_email()` so a mail-provider
outage never rolls back or blocks an order. The `send_emails` job flushes pending rows
with exponential backoff up to 5 attempts.
"""

from datetime import timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.dates import coerce_utc, now_utc
from app.core.logging import log_outbox_failure_alert
from app.models.enums import OutboxStatus
from app.models.platform import EmailOutbox
from app.providers.mail.types import Mailer

MAX_EMAIL_ATTEMPTS = 5


def enqueue_email(
    db: Session,
    *,
    to_email: str,
    subject: str,
    template: str,
    body_text: str,
    payload: dict[str, Any] | None = None,
) -> EmailOutbox:
    merged_payload: dict[str, Any] = dict(payload or {})
    merged_payload["bodyText"] = body_text
    row = EmailOutbox(
        to_email=to_email.strip(),
        subject=subject.strip()[:255],
        template=template.strip()[:120],
        payload=merged_payload,
        status=OutboxStatus.PENDING,
        attempts=0,
        next_attempt_at=now_utc(),
    )
    db.add(row)
    db.flush()
    return row


def process_pending_emails(
    db: Session,
    *,
    mailer: Mailer,
    batch_size: int = 50,
) -> int:
    now = now_utc()
    is_pg = db.get_bind().dialect.name == "postgresql"
    stmt = (
        sa.select(EmailOutbox)
        .where(
            EmailOutbox.status == OutboxStatus.PENDING,
            EmailOutbox.next_attempt_at <= now,
        )
        .order_by(EmailOutbox.next_attempt_at.asc(), EmailOutbox.created_at.asc())
        .limit(batch_size)
    )
    if is_pg:
        stmt = stmt.with_for_update(skip_locked=True)

    rows = list(db.execute(stmt).scalars().all())
    processed = 0
    for row in rows:
        if coerce_utc(row.next_attempt_at) > now:
            continue
        body_text = str((row.payload or {}).get("bodyText", row.subject))
        try:
            mailer.send(to=row.to_email, subject=row.subject, text_body=body_text)
            row.status = OutboxStatus.SENT
            row.attempts += 1
            row.sent_at = now
            row.last_error = None
            processed += 1
        except Exception as exc:
            row.attempts += 1
            row.last_error = str(exc)[:500]
            if row.attempts >= MAX_EMAIL_ATTEMPTS:
                row.status = OutboxStatus.FAILED
                log_outbox_failure_alert(
                    outbox_id=row.id,
                    template=row.template,
                    attempts=row.attempts,
                )
            else:
                backoff_seconds = 60 * (2 ** (row.attempts - 1))
                row.next_attempt_at = now + timedelta(seconds=backoff_seconds)
    db.flush()
    return processed

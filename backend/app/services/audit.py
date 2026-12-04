"""Audit logging service for administrative and security actions (`docs/DATA_MODEL.md`)."""

from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.core.cache import invalidate_public_cache
from app.core.context import get_client_ip, get_request_id
from app.models.platform import AuditLog


def record_audit(
    db: Session,
    *,
    actor_id: str,
    action: str,
    entity_type: str,
    entity_id: str,
    details: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditLog:
    payload = details if details is not None else metadata
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=payload,
        ip_address=get_client_ip(),
        request_id=get_request_id(),
    )
    db.add(entry)
    db.flush()
    invalidate_public_cache()
    return entry


def list_audit_logs(
    db: Session,
    *,
    entity_type: str | None = None,
    action: str | None = None,
    actor_id: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AuditLog], int]:
    filters: list[sa.ColumnElement[bool]] = []
    if entity_type:
        filters.append(AuditLog.entity_type == entity_type)
    if action:
        filters.append(AuditLog.action == action)
    if actor_id:
        filters.append(AuditLog.actor_id == actor_id)

    count_stmt = sa.select(sa.func.count(AuditLog.id)).where(*filters)
    total = int(db.execute(count_stmt).scalar_one())

    stmt = (
        sa.select(AuditLog)
        .options(joinedload(AuditLog.actor))
        .where(*filters)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().all())
    return rows, total

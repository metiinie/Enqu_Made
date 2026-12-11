from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, new_id, utcnow
from app.db.types import JsonVariant, UuidStr
from app.models.enums import ContentStatus, FeatureType, OutboxStatus

if TYPE_CHECKING:
    from app.models.user import User


class HomepageFeature(Base):
    __tablename__ = "homepage_features"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    type: Mapped[FeatureType] = mapped_column(
        sa.Enum(FeatureType, native_enum=False, length=32), nullable=False
    )
    ref_id: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    position: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=True, server_default=sa.true()
    )
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(sa.String(120), primary_key=True)
    value: Mapped[Any] = mapped_column(JsonVariant, nullable=False)
    confirmed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    confirmed_by_id: Mapped[str | None] = mapped_column(UuidStr(), nullable=True)
    updated_by_id: Mapped[str | None] = mapped_column(UuidStr(), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=sa.func.now(),
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        sa.Index("ix_audit_logs_entity", "entity_type", "entity_id"),
        sa.Index("ix_audit_logs_actor_created", "actor_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    actor_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("users.id"), nullable=True
    )
    action: Mapped[str] = mapped_column(sa.String(120), nullable=False)
    entity_type: Mapped[str] = mapped_column(sa.String(80), nullable=False)
    entity_id: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    details: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    request_id: Mapped[str | None] = mapped_column(sa.String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

    actor: Mapped[User | None] = relationship(back_populates="audit_logs")

    @property
    def meta(self) -> dict[str, Any] | None:
        return self.details


class ContentPage(Base):
    __tablename__ = "content_pages"

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    slug: Mapped[str] = mapped_column(sa.String(80), nullable=False, unique=True)
    title: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    body_markdown: Mapped[str] = mapped_column(sa.Text, nullable=False)
    status: Mapped[ContentStatus] = mapped_column(
        sa.Enum(ContentStatus, native_enum=False, length=32),
        nullable=False,
        default=ContentStatus.DRAFT,
        server_default=ContentStatus.DRAFT.value,
    )
    updated_by_id: Mapped[str | None] = mapped_column(UuidStr(), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
        server_default=sa.func.now(),
    )


class EmailOutbox(Base):
    __tablename__ = "email_outbox"
    __table_args__ = (sa.Index("ix_email_outbox_status_next_attempt", "status", "next_attempt_at"),)

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    to_email: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    subject: Mapped[str] = mapped_column(sa.String(255), nullable=False)
    template: Mapped[str] = mapped_column(sa.String(120), nullable=False)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    status: Mapped[OutboxStatus] = mapped_column(
        sa.Enum(OutboxStatus, native_enum=False, length=32),
        nullable=False,
        default=OutboxStatus.PENDING,
        server_default=OutboxStatus.PENDING.value,
    )
    attempts: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0, server_default="0")
    next_attempt_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )
    last_error: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )
    sent_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)


class RateLimitCounter(Base):
    __tablename__ = "rate_limit_counters"

    key: Mapped[str] = mapped_column(sa.String(200), primary_key=True)
    window_start: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), primary_key=True)
    count: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=1, server_default="1")


class AdminNotification(Base):
    __tablename__ = "admin_notifications"
    __table_args__ = (
        sa.Index("ix_admin_notifications_read_created", "is_read", "created_at"),
        sa.Index("ix_admin_notifications_kind_created", "kind", "created_at"),
    )

    id: Mapped[str] = mapped_column(UuidStr(), primary_key=True, default=new_id)
    kind: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    severity: Mapped[str] = mapped_column(
        sa.String(16), nullable=False, default="INFO", server_default="INFO"
    )
    title: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    message: Mapped[str] = mapped_column(sa.Text, nullable=False)
    href: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    actor_user_id: Mapped[str | None] = mapped_column(
        UuidStr(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_label: Mapped[str | None] = mapped_column(sa.String(160), nullable=True)
    entity_type: Mapped[str | None] = mapped_column(sa.String(80), nullable=True)
    entity_id: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    details: Mapped[dict[str, Any] | None] = mapped_column(JsonVariant, nullable=True)
    is_read: Mapped[bool] = mapped_column(
        sa.Boolean, nullable=False, default=False, server_default=sa.false()
    )
    read_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )


class StoredMediaBlob(Base):
    __tablename__ = "stored_media_blobs"

    file_key: Mapped[str] = mapped_column(sa.String(512), primary_key=True)
    bucket: Mapped[str] = mapped_column(sa.String(16), nullable=False)
    content_type: Mapped[str] = mapped_column(sa.String(80), nullable=False)
    data: Mapped[bytes] = mapped_column(sa.LargeBinary, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, default=utcnow, server_default=sa.func.now()
    )

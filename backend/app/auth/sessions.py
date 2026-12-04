"""Database-backed cookie session management."""

from datetime import timedelta

import sqlalchemy as sa
from fastapi import Request, Response
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.dates import coerce_utc, now_utc
from app.core.security import generate_token, hash_token
from app.models.enums import UserStatus
from app.models.user import User, UserSession


def create_user_session(
    db: Session,
    *,
    user_id: str,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, UserSession]:
    settings = get_settings()
    raw_token = generate_token(32)
    expires_at = now_utc() + timedelta(days=settings.session_ttl_days)
    session_row = UserSession(
        user_id=user_id,
        token_hash=hash_token(raw_token),
        expires_at=expires_at,
        user_agent=(user_agent or "")[:512] or None,
        ip_address=(ip_address or "")[:64] or None,
    )
    db.add(session_row)
    db.flush()
    return raw_token, session_row


def resolve_session_user(db: Session, raw_token: str | None) -> tuple[User, UserSession] | None:
    if not raw_token:
        return None
    digest = hash_token(raw_token)
    stmt = (
        sa.select(UserSession)
        .options(joinedload(UserSession.user).joinedload(User.seller_profile))
        .where(UserSession.token_hash == digest)
    )
    session_row = db.execute(stmt).scalar_one_or_none()
    if session_row is None or session_row.revoked_at is not None:
        return None
    if coerce_utc(session_row.expires_at) <= now_utc():
        return None
    user = session_row.user
    if user.status != UserStatus.ACTIVE:
        return None
    return user, session_row


def revoke_session_by_token(db: Session, raw_token: str | None) -> None:
    if not raw_token:
        return
    digest = hash_token(raw_token)
    stmt = (
        sa.update(UserSession)
        .where(UserSession.token_hash == digest, UserSession.revoked_at.is_(None))
        .values(revoked_at=now_utc())
    )
    db.execute(stmt)


def revoke_all_user_sessions(db: Session, user_id: str) -> None:
    stmt = (
        sa.update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=now_utc())
    )
    db.execute(stmt)


def extract_session_cookie(request: Request) -> str | None:
    settings = get_settings()
    return request.cookies.get(settings.session_cookie_name)


def set_session_cookie(response: Response, raw_token: str) -> None:
    settings = get_settings()
    is_secure = settings.app_env == "production" or settings.frontend_url.startswith("https://")
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_token,
        max_age=settings.session_ttl_days * 24 * 60 * 60,
        httponly=True,
        secure=is_secure,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        samesite="lax",
    )

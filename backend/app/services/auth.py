"""Authentication business logic (`docs/ARCHITECTURE.md` §4 & `docs/API.md` §2)."""

from datetime import timedelta

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.dates import coerce_utc, now_utc
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    UnauthorizedError,
    ValidationAppError,
)
from app.core.phone import normalize_phone
from app.core.security import (
    generate_token,
    hash_password,
    hash_token,
    is_common_weak_password,
    verify_password,
)
from app.models.enums import Role, UserStatus
from app.models.user import EmailVerificationToken, PasswordResetToken, User, UserSession
from app.providers.mail.types import Mailer
from app.schemas.auth import AuthUserResponse, LoginRequest, RegisterRequest
from app.services.audit import record_audit
from app.services.emails import enqueue_email
from app.services.notifications import safe_mailer_send
from app.services.session_tokens import create_user_session, revoke_all_user_sessions

_DUMMY_PASSWORD_HASH = hash_password("enku-made-timing-guard-placeholder")
PASSWORD_RESET_TTL_MINUTES = 60
EMAIL_VERIFY_TTL_HOURS = 48


def _validate_password_policy(password: str) -> None:
    if is_common_weak_password(password):
        raise ValidationAppError(
            "Please choose a stronger password that is not commonly guessed.",
            code="WEAK_PASSWORD",
        )


def to_auth_user_response(user: User) -> AuthUserResponse:
    seller = user.seller_profile
    return AuthUserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        status=user.status,
        email_verified=user.email_verified_at is not None,
        seller_status=seller.status if seller is not None else None,
        seller_slug=seller.slug if seller is not None else None,
        created_at=user.created_at,
    )


def issue_email_verification_token(db: Session, user: User) -> str:
    now = now_utc()
    db.execute(
        sa.update(EmailVerificationToken)
        .where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    raw_verify_token = generate_token(32)
    db.add(
        EmailVerificationToken(
            user_id=user.id,
            token_hash=hash_token(raw_verify_token),
            expires_at=now + timedelta(hours=EMAIL_VERIFY_TTL_HOURS),
        )
    )
    verify_url = f"{get_settings().frontend_url.rstrip('/')}/verify-email?token={raw_verify_token}"
    enqueue_email(
        db,
        to_email=user.email,
        subject="Verify your Enku Made email address",
        template="auth.verify_email",
        body_text=(
            f"Hello {user.name},\n\n"
            f"Welcome to Enku Made! Confirm your email address using the link below:\n"
            f"{verify_url}\n"
        ),
        payload={"userId": user.id, "verifyUrl": verify_url},
    )
    return raw_verify_token


def register_customer(
    db: Session,
    data: RegisterRequest,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[User, str]:
    _validate_password_policy(data.password)
    normalized_email = data.email.strip().lower()
    existing_email = db.execute(
        sa.select(User.id).where(sa.func.lower(User.email) == normalized_email)
    ).scalar_one_or_none()
    if existing_email is not None:
        raise ConflictError("An account with this email already exists.", code="EMAIL_TAKEN")

    normalized_phone = normalize_phone(data.phone)
    if normalized_phone is not None:
        existing_phone = db.execute(
            sa.select(User.id).where(User.phone == normalized_phone)
        ).scalar_one_or_none()
        if existing_phone is not None:
            raise ConflictError(
                "An account with this phone number already exists.", code="PHONE_TAKEN"
            )

    user = User(
        name=data.name,
        email=normalized_email,
        phone=normalized_phone,
        password_hash=hash_password(data.password),
        role=Role.CUSTOMER,
        status=UserStatus.ACTIVE,
    )
    db.add(user)
    db.flush()

    issue_email_verification_token(db, user)

    raw_token, _ = create_user_session(
        db,
        user_id=user.id,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    db.flush()
    db.refresh(user)
    return user, raw_token


def verify_email_token(db: Session, *, raw_token: str) -> User:
    digest = hash_token(raw_token.strip())
    stmt = (
        sa.select(EmailVerificationToken)
        .options(joinedload(EmailVerificationToken.user).joinedload(User.seller_profile))
        .where(EmailVerificationToken.token_hash == digest)
    )
    token_row = db.execute(stmt).scalar_one_or_none()
    now = now_utc()
    if (
        token_row is None
        or token_row.used_at is not None
        or coerce_utc(token_row.expires_at) <= now
    ):
        raise ValidationAppError(
            "This email verification link is invalid or has expired.",
            code="INVALID_VERIFICATION_TOKEN",
        )
    user = token_row.user
    token_row.used_at = now
    if user.email_verified_at is None:
        user.email_verified_at = now
    db.flush()
    return user


def resend_verification_email(db: Session, *, user: User) -> None:
    if user.email_verified_at is not None:
        return
    issue_email_verification_token(db, user)
    db.flush()


def change_user_password(
    db: Session,
    *,
    user: User,
    current_password: str,
    new_password: str,
    keep_raw_session_token: str | None = None,
) -> None:
    if not verify_password(current_password, user.password_hash):
        raise UnauthorizedError("Current password is incorrect.", code="INVALID_CREDENTIALS")
    _validate_password_policy(new_password)
    user.password_hash = hash_password(new_password)

    now = now_utc()
    keep_digest = hash_token(keep_raw_session_token) if keep_raw_session_token else None
    filters = [UserSession.user_id == user.id, UserSession.revoked_at.is_(None)]
    if keep_digest is not None:
        filters.append(UserSession.token_hash != keep_digest)
    db.execute(sa.update(UserSession).where(*filters).values(revoked_at=now))
    record_audit(
        db,
        actor_id=user.id,
        action="user.password_change",
        entity_type="User",
        entity_id=user.id,
        details={"otherSessionsRevoked": True},
    )
    db.flush()


def authenticate_user(
    db: Session,
    data: LoginRequest,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[User, str]:
    normalized_email = data.email.strip().lower()
    stmt = (
        sa.select(User)
        .options(joinedload(User.seller_profile))
        .where(sa.func.lower(User.email) == normalized_email)
    )
    user = db.execute(stmt).scalar_one_or_none()
    if user is None or user.deleted_at is not None:
        verify_password(data.password, _DUMMY_PASSWORD_HASH)
        raise UnauthorizedError("Invalid email or password.", code="INVALID_CREDENTIALS")

    if not verify_password(data.password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.", code="INVALID_CREDENTIALS")

    if user.status != UserStatus.ACTIVE:
        raise ForbiddenError(
            "Your account has been suspended. Please contact support.",
            code="ACCOUNT_SUSPENDED",
        )

    raw_token, _ = create_user_session(
        db,
        user_id=user.id,
        user_agent=user_agent,
        ip_address=ip_address,
    )
    db.flush()
    return user, raw_token


def request_password_reset(
    db: Session,
    *,
    email: str,
    mailer: Mailer,
) -> None:
    normalized_email = email.strip().lower()
    user = db.execute(
        sa.select(User).where(sa.func.lower(User.email) == normalized_email)
    ).scalar_one_or_none()

    if user is None or user.status != UserStatus.ACTIVE or user.deleted_at is not None:
        return

    now = now_utc()
    db.execute(
        sa.update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )

    raw_token = generate_token(32)
    reset_row = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=now + timedelta(minutes=PASSWORD_RESET_TTL_MINUTES),
    )
    db.add(reset_row)

    settings = get_settings()
    reset_url = f"{settings.frontend_url.rstrip('/')}/reset-password?token={raw_token}"
    text_body = (
        f"Hello {user.name},\n\n"
        f"Use the link below to reset your Enku Made password (valid for 60 minutes):\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    enqueue_email(
        db,
        to_email=user.email,
        subject="Reset your Enku Made password",
        template="auth.password_reset",
        body_text=text_body,
        payload={"userId": user.id, "resetUrl": reset_url},
    )
    db.flush()

    safe_mailer_send(
        mailer,
        to=user.email,
        subject="Reset your Enku Made password",
        text_body=text_body,
    )


def confirm_password_reset(
    db: Session,
    *,
    raw_token: str,
    new_password: str,
) -> None:
    _validate_password_policy(new_password)
    digest = hash_token(raw_token.strip())
    stmt = (
        sa.select(PasswordResetToken)
        .options(joinedload(PasswordResetToken.user))
        .where(PasswordResetToken.token_hash == digest)
    )
    token_row = db.execute(stmt).scalar_one_or_none()
    now = now_utc()

    if (
        token_row is None
        or token_row.used_at is not None
        or coerce_utc(token_row.expires_at) <= now
    ):
        raise ValidationAppError(
            "This password reset link is invalid or has expired.",
            code="INVALID_RESET_TOKEN",
        )

    user = token_row.user
    if user.status != UserStatus.ACTIVE:
        raise ForbiddenError("Account is suspended.", code="ACCOUNT_SUSPENDED")

    user.password_hash = hash_password(new_password)
    token_row.used_at = now
    revoke_all_user_sessions(db, user.id)
    db.flush()

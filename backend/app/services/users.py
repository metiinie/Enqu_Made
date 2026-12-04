"""Admin user listing, account status management, and privacy-compliant account anonymisation."""

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.auth.sessions import revoke_all_user_sessions
from app.core.dates import now_utc
from app.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationAppError,
)
from app.core.phone import normalize_phone
from app.core.security import generate_token, hash_password, verify_password
from app.models.catalogue import Product
from app.models.commerce import Cart, WishlistItem
from app.models.enums import ProductStatus, Role, SellerStatus, UserStatus
from app.models.user import Address, EmailVerificationToken, PasswordResetToken, User
from app.services.audit import record_audit


def list_users(
    db: Session,
    *,
    q: str | None = None,
    role: Role | None = None,
    status: UserStatus | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[User], int]:
    filters: list[sa.ColumnElement[bool]] = []
    if q:
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            sa.or_(
                sa.func.lower(User.name).like(pattern),
                sa.func.lower(User.email).like(pattern),
            )
        )
    if role is not None:
        filters.append(User.role == role)
    if status is not None:
        filters.append(User.status == status)

    total = int(db.execute(sa.select(sa.func.count(User.id)).where(*filters)).scalar_one())
    stmt = (
        sa.select(User)
        .options(joinedload(User.seller_profile))
        .where(*filters)
        .order_by(User.created_at.desc(), User.id.asc())
        .limit(limit)
        .offset(offset)
    )
    users = list(db.execute(stmt).scalars().all())
    return users, total


def update_user_status(
    db: Session,
    *,
    user_id: str,
    new_status: UserStatus,
    actor_id: str,
    reason: str | None = None,
) -> User:
    if user_id == actor_id and new_status == UserStatus.SUSPENDED:
        raise ValidationAppError("You cannot suspend your own admin account.")

    stmt = sa.select(User).options(joinedload(User.seller_profile)).where(User.id == user_id)
    user = db.execute(stmt).scalar_one_or_none()
    if user is None:
        raise NotFoundError("User not found.")

    previous_status = user.status
    user.status = new_status
    if new_status == UserStatus.SUSPENDED:
        revoke_all_user_sessions(db, user.id)

    record_audit(
        db,
        actor_id=actor_id,
        action="user.status_update",
        entity_type="User",
        entity_id=user.id,
        details={
            "previous": previous_status.value,
            "status": new_status.value,
            "reason": reason,
        },
    )
    db.commit()
    db.refresh(user)
    return user


def anonymise_and_deactivate_account(
    db: Session,
    *,
    user: User,
    current_password: str | None = None,
    require_password: bool = True,
) -> None:
    """Anonymise personal data while preserving immutable order, payment, and audit records."""
    if user.role == Role.ADMIN:
        raise ForbiddenError("Admin accounts cannot be self-deleted via the customer portal.")

    if (require_password or current_password is not None) and (
        not current_password or not verify_password(current_password, user.password_hash)
    ):
        raise UnauthorizedError("Incorrect password.", code="INVALID_PASSWORD")

    revoke_all_user_sessions(db, user.id)
    db.execute(sa.delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))
    db.execute(sa.delete(EmailVerificationToken).where(EmailVerificationToken.user_id == user.id))
    db.execute(sa.delete(Address).where(Address.user_id == user.id))
    db.execute(sa.delete(WishlistItem).where(WishlistItem.user_id == user.id))
    db.execute(sa.delete(Cart).where(Cart.user_id == user.id))

    if user.seller_profile is not None:
        seller = user.seller_profile
        seller.status = SellerStatus.SUSPENDED
        seller.status_reason = "Account deleted by owner"
        seller.payout_info = None
        seller.contact_preference = None
        db.execute(
            sa.update(Product)
            .where(Product.seller_id == seller.id)
            .values(status=ProductStatus.PAUSED, status_reason="Account deleted")
        )

    now = now_utc()
    user.name = "Deleted User"
    user.email = f"deleted-{user.id}@anonymised.enkumade.local"
    user.phone = None
    user.password_hash = hash_password(generate_token(32))
    user.status = UserStatus.SUSPENDED
    user.deleted_at = now
    db.commit()


def update_own_profile(
    db: Session,
    *,
    user: User,
    name: str | None = None,
    phone: str | None = None,
) -> User:
    if name is not None:
        cleaned_name = name.strip()
        if len(cleaned_name) < 2:
            raise ValidationAppError("Name must be at least 2 characters.")
        user.name = cleaned_name

    if phone is not None:
        cleaned_phone = normalize_phone(phone) if phone.strip() else None
        if cleaned_phone is not None and cleaned_phone != user.phone:
            dup = db.execute(
                sa.select(User.id).where(User.phone == cleaned_phone, User.id != user.id)
            ).scalar_one_or_none()
            if dup is not None:
                raise ConflictError("Phone number is already linked to another account.")
        user.phone = cleaned_phone

    db.commit()
    db.refresh(user)
    return user

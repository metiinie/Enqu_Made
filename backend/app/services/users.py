"""Admin user listing, account status management, and privacy-compliant account anonymisation."""

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.core.dates import now_utc
from app.core.exceptions import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnauthorizedError,
    ValidationAppError,
)
from app.core.phone import normalize_phone
from app.core.security import generate_token, hash_password, verify_password
from app.models.catalogue import Product
from app.models.commerce import Cart, Order, Shipment, WishlistItem
from app.models.enums import (
    OrderStatus,
    ProductStatus,
    Role,
    SellerStatus,
    ShipmentStatus,
    UserStatus,
)
from app.models.user import Address, EmailVerificationToken, PasswordResetToken, User
from app.services.audit import record_audit
from app.services.fulfilment import get_seller_dashboard
from app.services.session_tokens import revoke_all_user_sessions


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
    db.flush()
    if user.seller_profile is not None:
        from app.services.rankings import recompute_on_seller_change

        recompute_on_seller_change(db, user.seller_profile.id)
    db.refresh(user)
    return user


def anonymise_and_deactivate_account(
    db: Session,
    *,
    user: User,
    current_password: str | None = None,
    require_password: bool = True,
) -> None:
    """Anonymise personal data while preserving immutable order, payment, and audit records.

    Blocked while the user has open orders or an active seller shop with unpaid balance
    (`BUSINESS_RULES.md` §15).
    """
    if user.role == Role.ADMIN:
        raise ForbiddenError("Admin accounts cannot be self-deleted via the customer portal.")

    if (require_password or current_password is not None) and (
        not current_password or not verify_password(current_password, user.password_hash)
    ):
        raise UnauthorizedError("Incorrect password.", code="INVALID_PASSWORD")

    open_customer_orders = int(
        db.execute(
            sa.select(sa.func.count(Order.id)).where(
                Order.customer_id == user.id,
                Order.status.in_([OrderStatus.PENDING_PAYMENT, OrderStatus.PAID]),
            )
        ).scalar_one()
    )
    if open_customer_orders > 0:
        raise ConflictError(
            "You cannot delete your account while you have open orders in progress.",
            code="ACCOUNT_HAS_OPEN_ORDERS",
        )

    if user.seller_profile is not None:
        seller = user.seller_profile
        open_shipments = int(
            db.execute(
                sa.select(sa.func.count(Shipment.id))
                .join(Order, Shipment.order_id == Order.id)
                .where(
                    Shipment.seller_id == seller.id,
                    Order.status == OrderStatus.PAID,
                    Shipment.status.in_(
                        [
                            ShipmentStatus.PENDING,
                            ShipmentStatus.ACCEPTED,
                            ShipmentStatus.PREPARING,
                            ShipmentStatus.DISPATCHED,
                        ]
                    ),
                )
            ).scalar_one()
        )
        if open_shipments > 0:
            raise ConflictError(
                "You cannot delete your account while your shop has open shipments to fulfil.",
                code="SELLER_HAS_OPEN_SHIPMENTS",
            )
        if seller.status == SellerStatus.APPROVED:
            dash = get_seller_dashboard(db, seller)
            if dash.available_balance_minor > 0 or dash.pending_payouts_minor > 0:
                raise ConflictError(
                    "You cannot delete an active seller account while you have an unpaid balance.",
                    code="SELLER_HAS_UNPAID_BALANCE",
                )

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
    record_audit(
        db,
        actor_id=user.id,
        action="user.account_anonymised",
        entity_type="User",
        entity_id=user.id,
        details={"anonymised": True},
    )
    db.flush()
    if user.seller_profile is not None:
        from app.services.rankings import recompute_on_seller_change

        recompute_on_seller_change(db, user.seller_profile.id)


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

    db.flush()
    db.refresh(user)
    return user

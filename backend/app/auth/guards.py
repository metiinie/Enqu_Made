"""Authentication, CSRF verification, role and cross-tenant 404 ownership guards."""

from collections.abc import Callable

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.auth.csrf import verify_csrf
from app.auth.sessions import extract_session_cookie, resolve_session_user
from app.core.errors import ForbiddenError, NotFoundError, UnauthorizedError
from app.db.session import get_db
from app.models.enums import Role, SellerStatus
from app.models.seller import SellerProfile
from app.models.user import User

verify_csrf_origin = verify_csrf


def get_optional_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User | None:
    raw_token = extract_session_cookie(request)
    resolved = resolve_session_user(db, raw_token)
    if resolved is None:
        return None
    return resolved[0]


def require_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    verify_csrf(request)
    raw_token = extract_session_cookie(request)
    resolved = resolve_session_user(db, raw_token)
    if resolved is None:
        raise UnauthorizedError("Authentication required.", code="UNAUTHENTICATED")
    return resolved[0]


def require_role(*allowed_roles: Role) -> Callable[[User], User]:
    allowed_set = frozenset(allowed_roles)

    def _role_guard(user: User = Depends(require_user)) -> User:
        if user.role not in allowed_set:
            raise ForbiddenError("You do not have permission to access this area.")
        return user

    return _role_guard


def require_approved_seller(
    user: User = Depends(require_user),
) -> SellerProfile:
    if user.role != Role.SELLER or user.seller_profile is None:
        raise ForbiddenError("Seller account required.")
    if user.seller_profile.status != SellerStatus.APPROVED:
        raise ForbiddenError(
            "Your seller shop must be approved before performing this action.",
            code="SELLER_NOT_APPROVED",
        )
    return user.seller_profile


def assert_owns(
    resource_owner_id: str, actor_owner_id: str, resource_name: str = "resource"
) -> None:
    """Verify ownership; cross-tenant access returns 404 so existence is not leaked (v2)."""
    if resource_owner_id != actor_owner_id:
        raise NotFoundError(f"{resource_name.capitalize()} not found.")

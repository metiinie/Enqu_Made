"""Authentication and authorisation guards for Enku Made.

Full session verification and FastAPI dependencies (`require_user`, `require_role`,
`require_approved_seller`) are implemented in Phase 1. Ownership assertions live
here from day one so services can depend on them cleanly.
"""

from app.core.errors import ForbiddenError


def assert_owns(
    resource_owner_id: str, actor_owner_id: str, resource_name: str = "resource"
) -> None:
    """Verify that the acting seller or customer owns the target resource."""
    if resource_owner_id != actor_owner_id:
        raise ForbiddenError(f"You do not have permission to access this {resource_name}.")

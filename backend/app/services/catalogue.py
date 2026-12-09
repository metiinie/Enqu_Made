"""Category management and public category queries."""

from typing import Any

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.cache import invalidate_public_cache
from app.core.exceptions import ConflictError, NotFoundError, ValidationAppError
from app.core.slug import slugify
from app.models.catalogue import Category, Product
from app.schemas.catalogue import CategoryCreateRequest, CategoryUpdateRequest
from app.services.audit import record_audit


def list_public_categories(db: Session) -> list[Category]:
    stmt = (
        sa.select(Category)
        .where(Category.is_active.is_(True))
        .order_by(Category.position.asc(), Category.name.asc())
    )
    return list(db.execute(stmt).scalars().all())


def list_all_categories(db: Session) -> list[Category]:
    stmt = sa.select(Category).order_by(Category.position.asc(), Category.name.asc())
    return list(db.execute(stmt).scalars().all())


def _validate_parent(db: Session, parent_id: str | None, *, current_id: str | None = None) -> None:
    if parent_id is None:
        return
    if current_id is not None and parent_id == current_id:
        raise ValidationAppError("A category cannot be its own parent.")
    exists = db.execute(sa.select(Category.id).where(Category.id == parent_id)).scalar_one_or_none()
    if exists is None:
        raise NotFoundError("Parent category not found.")


def create_category(
    db: Session,
    data: CategoryCreateRequest,
    *,
    actor_id: str,
) -> Category:
    _validate_parent(db, data.parent_id)
    resolved_slug = slugify(data.slug if data.slug else data.name)

    existing = db.execute(
        sa.select(Category.id).where(Category.slug == resolved_slug)
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(
            f"A category with slug '{resolved_slug}' already exists.",
            code="CATEGORY_SLUG_TAKEN",
        )

    if data.position is None:
        max_pos = db.execute(sa.select(sa.func.max(Category.position))).scalar_one()
        next_position = 0 if max_pos is None else int(max_pos) + 1
    else:
        next_position = data.position

    category = Category(
        name=data.name,
        slug=resolved_slug,
        parent_id=data.parent_id,
        position=next_position,
        is_active=data.is_active,
    )
    db.add(category)
    db.flush()

    record_audit(
        db,
        actor_id=actor_id,
        action="category.create",
        entity_type="Category",
        entity_id=category.id,
        metadata={
            "name": category.name,
            "slug": category.slug,
            "position": category.position,
            "isActive": category.is_active,
        },
    )
    db.refresh(category)
    invalidate_public_cache()
    return category


def update_category(
    db: Session,
    *,
    category_id: str,
    data: CategoryUpdateRequest,
    actor_id: str,
) -> Category:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found.")

    before: dict[str, Any] = {
        "name": category.name,
        "slug": category.slug,
        "parentId": category.parent_id,
        "position": category.position,
        "isActive": category.is_active,
    }

    if data.name is not None:
        category.name = data.name

    if data.slug is not None:
        new_slug = slugify(data.slug)
        duplicate = db.execute(
            sa.select(Category.id).where(Category.slug == new_slug, Category.id != category.id)
        ).scalar_one_or_none()
        if duplicate is not None:
            raise ConflictError(
                f"A category with slug '{new_slug}' already exists.",
                code="CATEGORY_SLUG_TAKEN",
            )
        category.slug = new_slug

    if data.clear_parent:
        category.parent_id = None
    elif data.parent_id is not None:
        _validate_parent(db, data.parent_id, current_id=category.id)
        category.parent_id = data.parent_id

    if data.position is not None:
        category.position = data.position

    deactivated = False
    if data.is_active is not None and data.is_active != category.is_active:
        deactivated = data.is_active is False
        category.is_active = data.is_active

    after: dict[str, Any] = {
        "name": category.name,
        "slug": category.slug,
        "parentId": category.parent_id,
        "position": category.position,
        "isActive": category.is_active,
    }

    record_audit(
        db,
        actor_id=actor_id,
        action="category.deactivate" if deactivated else "category.update",
        entity_type="Category",
        entity_id=category.id,
        metadata={"before": before, "after": after},
    )
    db.flush()
    db.refresh(category)
    invalidate_public_cache()
    return category


def delete_category(
    db: Session,
    *,
    category_id: str,
    actor_id: str,
) -> None:
    category = db.get(Category, category_id)
    if category is None:
        raise NotFoundError("Category not found.")

    referenced_products = int(
        db.execute(
            sa.select(sa.func.count(Product.id)).where(Product.category_id == category.id)
        ).scalar_one()
    )
    db.execute(sa.update(Category).where(Category.parent_id == category.id).values(parent_id=None))
    if referenced_products > 0:
        category.is_active = False
        mode = "soft_deactivated"
    else:
        db.delete(category)
        mode = "deleted"

    record_audit(
        db,
        actor_id=actor_id,
        action="category.delete",
        entity_type="Category",
        entity_id=category_id,
        metadata={"slug": category.slug, "mode": mode},
    )
    db.flush()
    invalidate_public_cache()


def reorder_categories(
    db: Session,
    *,
    ordered_ids: list[str],
    actor_id: str,
) -> list[Category]:
    if len(set(ordered_ids)) != len(ordered_ids):
        raise ValidationAppError("Duplicate category IDs in reorder list.")

    categories = list(
        db.execute(sa.select(Category).where(Category.id.in_(ordered_ids))).scalars().all()
    )
    by_id = {cat.id: cat for cat in categories}
    missing = [cid for cid in ordered_ids if cid not in by_id]
    if missing:
        raise NotFoundError(f"Categories not found: {', '.join(missing)}")

    for idx, cid in enumerate(ordered_ids):
        by_id[cid].position = idx

    record_audit(
        db,
        actor_id=actor_id,
        action="category.reorder",
        entity_type="Category",
        entity_id="all",
        metadata={"orderedIds": ordered_ids},
    )
    db.flush()
    invalidate_public_cache()
    return list_all_categories(db)

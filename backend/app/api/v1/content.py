"""Public content pages & public settings endpoints (`docs/API.md` §2)."""

from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.enums import ContentStatus
from app.schemas.base import CamelModel
from app.services import content as content_service
from app.services import settings as settings_service

router = APIRouter(tags=["content"])


class ContentPageResponse(CamelModel):
    slug: str
    title: str
    body_markdown: str
    status: ContentStatus
    is_draft: bool
    updated_at: datetime


@router.get("/content/{slug}", response_model=ContentPageResponse)
def get_public_content(slug: str, db: Session = Depends(get_db)) -> ContentPageResponse:
    page = content_service.get_content_page_by_slug(db, slug)
    return ContentPageResponse(
        slug=page.slug,
        title=page.title,
        body_markdown=page.body_markdown,
        status=page.status,
        is_draft=page.status == ContentStatus.DRAFT,
        updated_at=page.updated_at,
    )


@router.get("/settings/public")
def get_public_platform_settings(db: Session = Depends(get_db)) -> dict[str, Any]:
    return settings_service.get_public_settings(db)

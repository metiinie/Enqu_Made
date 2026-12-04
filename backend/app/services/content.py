"""Policy and static content pages service (`content_pages`, `docs/BUSINESS_RULES.md` §12)."""

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.core.dates import now_utc
from app.core.errors import NotFoundError
from app.models.enums import ContentStatus
from app.models.platform import ContentPage
from app.services.audit import record_audit

DEFAULT_CONTENT_PAGES: tuple[tuple[str, str, str], ...] = (
    (
        "terms",
        "Terms of Use",
        "DRAFT: owner to confirm — Placeholder structure for Enku Made Terms of Use.\n\n"
        "1. Marketplace scope & Ethiopian handmade authenticity\n"
        "2. Account responsibilities\n"
        "3. Order verification & ETB pricing\n",
    ),
    (
        "privacy",
        "Privacy Notice",
        "DRAFT: owner to confirm — Placeholder structure for Enku Made Privacy Notice.\n\n"
        "1. Personal data collected for orders and artisan verification\n"
        "2. Encrypted payout records & private verification documents\n"
        "3. Account deletion & anonymisation rights\n",
    ),
    (
        "returns",
        "Returns & Refunds Policy",
        "DRAFT: owner to confirm — Placeholder structure for Returns, Refunds & Disputes.\n\n"
        "1. Pre-dispatch cancellation and automatic refund\n"
        "2. Damaged or misdescribed item claims\n"
        "3. Made-to-order handmade items\n",
    ),
    (
        "delivery",
        "Delivery Policy",
        "DRAFT: owner to confirm — Placeholder structure for Ethiopian Delivery Zones.\n\n"
        "1. Active Ethiopian service cities and per-seller shipment fees\n"
        "2. Seller acceptance window and preparation lead times\n",
    ),
    (
        "seller-terms",
        "Seller & Artisan Terms",
        "DRAFT: owner to confirm — Placeholder structure for Enku Made Artisan Terms.\n\n"
        "1. Shop verification documents and handmade standards\n"
        "2. Order acceptance SLA and fulfilment responsibilities\n"
        "3. Commission and manual settlement payouts\n",
    ),
    (
        "review-rules",
        "Verified Review Rules",
        "DRAFT: owner to confirm — Placeholder structure for Buyer Review Guidelines.\n\n"
        "1. Verified buyers of delivered orders only\n"
        "2. Honest, respectful feedback; single public artisan response\n"
        "3. Audited admin moderation for abusive content\n",
    ),
    (
        "about",
        "About Enku Made",
        "DRAFT: owner to confirm — Enku Made connects verified Ethiopian artisans with "
        "customers via transparent ETB pricing, verified buyer reviews, and fair sales rankings.",
    ),
    (
        "help",
        "Help & Frequently Asked Questions",
        "DRAFT: owner to confirm — Need help with an order, delivery zone, or artisan application? "
        "Use the artisan enquiry form or contact Enku Made support.",
    ),
)


def ensure_default_content_pages(db: Session) -> int:
    created = 0
    for slug, title, body in DEFAULT_CONTENT_PAGES:
        existing = db.execute(
            sa.select(ContentPage).where(ContentPage.slug == slug)
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                ContentPage(
                    slug=slug,
                    title=title,
                    body_markdown=body,
                    status=ContentStatus.DRAFT,
                )
            )
            created += 1
    if created > 0:
        db.flush()
    return created


def get_content_page_by_slug(db: Session, slug: str) -> ContentPage:
    cleaned = slug.strip().lower()
    row = db.execute(sa.select(ContentPage).where(ContentPage.slug == cleaned)).scalar_one_or_none()
    if row is not None:
        return row
    # Seed lazily if DB was created without running seed
    for def_slug, def_title, def_body in DEFAULT_CONTENT_PAGES:
        if def_slug == cleaned:
            page = ContentPage(
                slug=def_slug,
                title=def_title,
                body_markdown=def_body,
                status=ContentStatus.DRAFT,
            )
            db.add(page)
            db.commit()
            db.refresh(page)
            return page
    raise NotFoundError("Content page not found.")


def list_all_content_pages(db: Session) -> list[ContentPage]:
    ensure_default_content_pages(db)
    db.commit()
    rows = list(db.execute(sa.select(ContentPage).order_by(ContentPage.slug.asc())).scalars().all())
    return rows


def update_content_page(
    db: Session,
    *,
    slug: str,
    title: str,
    body_markdown: str,
    status: ContentStatus,
    actor_id: str,
) -> ContentPage:
    page = get_content_page_by_slug(db, slug)
    page.title = title.strip()
    page.body_markdown = body_markdown.strip()
    page.status = status
    page.updated_by_id = actor_id
    page.updated_at = now_utc()

    record_audit(
        db,
        actor_id=actor_id,
        action="content_page.update",
        entity_type="ContentPage",
        entity_id=page.slug,
        details={"slug": page.slug, "status": str(status), "title": page.title},
    )
    db.commit()
    db.refresh(page)
    return page

"""Customer-to-artisan enquiry submission, seller inbox, and admin oversight."""

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import NotFoundError, ValidationAppError, assert_owns
from app.models.catalogue import Product
from app.models.enums import EnquiryStatus, ProductStatus, SellerStatus, UserStatus
from app.models.seller import Enquiry, SellerProfile
from app.models.user import User
from app.providers.mail.types import Mailer
from app.schemas.fulfilment import AdminEnquiryItemResponse, SellerEnquiryItemResponse
from app.services import admin_notifications as admin_notifications_service
from app.services.audit import record_audit
from app.services.emails import enqueue_email


def create_artisan_enquiry(
    db: Session,
    *,
    name: str,
    email: str,
    message: str,
    seller_slug: str | None = None,
    seller_id: str | None = None,
    product_id: str | None = None,
    customer_id: str | None = None,
) -> Enquiry:
    if not seller_slug and not seller_id:
        raise ValidationAppError("Either sellerId or sellerSlug is required.")

    stmt = (
        sa.select(SellerProfile)
        .options(joinedload(SellerProfile.user))
        .join(User, SellerProfile.user_id == User.id)
        .where(
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    )
    if seller_slug and seller_slug.strip():
        stmt = stmt.where(SellerProfile.slug == seller_slug.strip())
    elif seller_id and seller_id.strip():
        stmt = stmt.where(SellerProfile.id == seller_id.strip())

    seller = db.execute(stmt).scalar_one_or_none()
    if seller is None:
        raise NotFoundError("Artisan shop not found.")

    resolved_product_id: str | None = None
    if product_id:
        prod = db.execute(
            sa.select(Product.id).where(
                Product.id == product_id,
                Product.seller_id == seller.id,
                Product.status == ProductStatus.PUBLISHED,
                Product.deleted_at.is_(None),
            )
        ).scalar_one_or_none()
        if prod is None:
            raise NotFoundError("Referenced product not found for this artisan.")
        resolved_product_id = prod

    enquiry = Enquiry(
        seller_id=seller.id,
        product_id=resolved_product_id,
        customer_id=customer_id,
        name=name.strip(),
        email=email.strip().lower(),
        message=message.strip(),
    )
    db.add(enquiry)
    db.flush()

    enqueue_email(
        db,
        to_email=seller.user.email,
        subject=f"New customer enquiry for {seller.shop_name}",
        template="enquiry.received",
        body_text=(
            f"Hello {seller.shop_name},\n\n"
            f"You received a new enquiry from {enquiry.name} on Enku Made:\n\n"
            f"{enquiry.message}\n"
        ),
        payload={"enquiryId": enquiry.id, "sellerId": seller.id},
    )
    db.refresh(enquiry)
    admin_notifications_service.create_admin_notification(
        db,
        kind="ENQUIRY_CREATED",
        severity="INFO",
        title=f"New enquiry for {seller.shop_name}",
        message=f"{enquiry.name} ({enquiry.email}) messaged {seller.shop_name}.",
        href="/admin/enquiries",
        actor_user_id=customer_id,
        actor_label=f"{enquiry.name} ({enquiry.email})",
        entity_type="Enquiry",
        entity_id=enquiry.id,
        details={"sellerId": seller.id, "sellerShopName": seller.shop_name},
    )
    return enquiry


def _to_seller_enquiry_response(enquiry: Enquiry) -> SellerEnquiryItemResponse:
    return SellerEnquiryItemResponse(
        id=enquiry.id,
        seller_id=enquiry.seller_id,
        product_id=enquiry.product_id,
        product_title=enquiry.product.title if enquiry.product is not None else None,
        name=enquiry.name,
        email=enquiry.email,
        message=enquiry.message,
        reply=enquiry.reply,
        status=enquiry.status,
        created_at=enquiry.created_at,
    )


def list_seller_enquiries(db: Session, seller_id: str) -> list[SellerEnquiryItemResponse]:
    stmt = (
        sa.select(Enquiry)
        .options(joinedload(Enquiry.product))
        .where(Enquiry.seller_id == seller_id)
        .order_by(Enquiry.created_at.desc(), Enquiry.id.asc())
    )
    rows = list(db.execute(stmt).scalars().all())
    return [_to_seller_enquiry_response(r) for r in rows]


def list_admin_enquiries(
    db: Session,
    *,
    status: EnquiryStatus | None = None,
    seller_id: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[AdminEnquiryItemResponse], int]:
    filters: list[sa.ColumnElement[bool]] = []
    if status is not None:
        filters.append(Enquiry.status == status)
    if seller_id:
        filters.append(Enquiry.seller_id == seller_id)

    total = int(db.execute(sa.select(sa.func.count(Enquiry.id)).where(*filters)).scalar_one())
    stmt = (
        sa.select(Enquiry)
        .options(joinedload(Enquiry.product), joinedload(Enquiry.seller))
        .where(*filters)
        .order_by(Enquiry.created_at.desc(), Enquiry.id.asc())
        .limit(limit)
        .offset(offset)
    )
    rows = list(db.execute(stmt).scalars().all())
    items = [
        AdminEnquiryItemResponse(
            **_to_seller_enquiry_response(r).model_dump(),
            seller_shop_name=r.seller.shop_name,
            seller_slug=r.seller.slug,
        )
        for r in rows
    ]
    return items, total


def reply_to_seller_enquiry(
    db: Session,
    *,
    enquiry_id: str,
    seller: SellerProfile,
    reply_text: str,
    mailer: Mailer,
) -> SellerEnquiryItemResponse:
    stmt = sa.select(Enquiry).options(joinedload(Enquiry.product)).where(Enquiry.id == enquiry_id)
    enquiry = db.execute(stmt).scalar_one_or_none()
    if enquiry is None:
        raise NotFoundError("Enquiry not found.")
    assert_owns(enquiry.seller_id, seller.id, "enquiry")

    enquiry.reply = reply_text.strip()
    enquiry.status = EnquiryStatus.ANSWERED
    enqueue_email(
        db,
        to_email=enquiry.email,
        subject=f"Reply from {seller.shop_name} on Enku Made",
        template="enquiry.replied",
        body_text=(
            f"Hello {enquiry.name},\n\n{seller.shop_name} replied to your enquiry:\n\n"
            f"{enquiry.reply}\n"
        ),
        payload={"enquiryId": enquiry.id, "sellerId": seller.id},
    )
    db.flush()
    return _to_seller_enquiry_response(enquiry)


def close_seller_enquiry(
    db: Session,
    *,
    enquiry_id: str,
    seller_id: str,
) -> SellerEnquiryItemResponse:
    stmt = sa.select(Enquiry).options(joinedload(Enquiry.product)).where(Enquiry.id == enquiry_id)
    enquiry = db.execute(stmt).scalar_one_or_none()
    if enquiry is None:
        raise NotFoundError("Enquiry not found.")
    assert_owns(enquiry.seller_id, seller_id, "enquiry")

    enquiry.status = EnquiryStatus.CLOSED
    db.flush()
    return _to_seller_enquiry_response(enquiry)


def update_admin_enquiry(
    db: Session,
    *,
    enquiry_id: str,
    status: EnquiryStatus | None = None,
    reply: str | None = None,
    actor_id: str,
    mailer: Mailer,
) -> AdminEnquiryItemResponse:
    stmt = (
        sa.select(Enquiry)
        .options(joinedload(Enquiry.product), joinedload(Enquiry.seller))
        .where(Enquiry.id == enquiry_id)
    )
    enquiry = db.execute(stmt).scalar_one_or_none()
    if enquiry is None:
        raise NotFoundError("Enquiry not found.")

    previous_status = enquiry.status
    cleaned_reply = reply.strip() if reply is not None else None
    if cleaned_reply:
        enquiry.reply = cleaned_reply
        if status is None:
            enquiry.status = EnquiryStatus.ANSWERED
    if status is not None:
        enquiry.status = status

    if cleaned_reply and enquiry.email:
        enqueue_email(
            db,
            to_email=enquiry.email,
            subject=f"Update on your enquiry for {enquiry.seller.shop_name} — Enku Made",
            template="enquiry.admin_reply",
            body_text=(
                f"Hello {enquiry.name},\n\n"
                f"Our marketplace team updated your enquiry for {enquiry.seller.shop_name}:\n\n"
                f"{cleaned_reply}\n"
            ),
            payload={"enquiryId": enquiry.id, "sellerId": enquiry.seller_id},
        )

    record_audit(
        db,
        actor_id=actor_id,
        action="enquiry.admin_update",
        entity_type="Enquiry",
        entity_id=enquiry.id,
        details={
            "previousStatus": previous_status.value,
            "status": enquiry.status.value,
            "hasReply": bool(cleaned_reply),
        },
    )
    db.flush()
    return AdminEnquiryItemResponse(
        **_to_seller_enquiry_response(enquiry).model_dump(),
        seller_shop_name=enquiry.seller.shop_name,
        seller_slug=enquiry.seller.slug,
    )

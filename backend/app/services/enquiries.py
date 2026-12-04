"""Customer-to-artisan enquiry submission and seller inbox management."""

import sqlalchemy as sa
from sqlalchemy.orm import Session, joinedload

from app.auth.guards import assert_owns
from app.core.errors import NotFoundError
from app.models.catalogue import Product
from app.models.enums import EnquiryStatus, ProductStatus, SellerStatus, UserStatus
from app.models.seller import Enquiry, SellerProfile
from app.models.user import User
from app.providers.mail.types import Mailer
from app.schemas.fulfilment import SellerEnquiryItemResponse
from app.services.notifications import send_enquiry_reply_email


def create_artisan_enquiry(
    db: Session,
    *,
    seller_slug: str,
    name: str,
    email: str,
    message: str,
    product_id: str | None = None,
    customer_id: str | None = None,
) -> Enquiry:
    stmt = (
        sa.select(SellerProfile)
        .join(User, SellerProfile.user_id == User.id)
        .where(
            SellerProfile.slug == seller_slug.strip(),
            SellerProfile.status == SellerStatus.APPROVED,
            User.status == UserStatus.ACTIVE,
        )
    )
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
    db.commit()
    db.refresh(enquiry)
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
    db.commit()

    send_enquiry_reply_email(
        mailer,
        to_email=enquiry.email,
        customer_name=enquiry.name,
        shop_name=seller.shop_name,
        reply_text=enquiry.reply,
    )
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
    db.commit()
    return _to_seller_enquiry_response(enquiry)

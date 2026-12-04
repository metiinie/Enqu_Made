"""Best-effort immediate mailer helpers (`AT-24`: mail outages never fail business actions).

Authoritative delivery is guaranteed by `email_outbox` (`services/emails.py`). These helpers
deliver immediately in local/dev/test when the mailer is healthy while catching any provider
outage so orders, payments, and moderation never fail.
"""

from app.core.config import get_settings
from app.models.enums import ItemStatus, ProductStatus, RefundStatus, SellerStatus
from app.providers.mail.types import Mailer


def safe_mailer_send(mailer: Mailer, *, to: str, subject: str, text_body: str) -> None:
    try:
        mailer.send(to=to, subject=subject, text_body=text_body)
    except Exception:
        # Never propagate mail transport errors into business transactions (`AT-24`)
        return


def send_seller_status_email(
    mailer: Mailer,
    *,
    to_email: str,
    seller_name: str,
    shop_name: str,
    status: SellerStatus,
    reason: str | None = None,
) -> tuple[str, str] | None:
    frontend_url = get_settings().frontend_url.rstrip("/")
    reason_block = f"\nNotes from our team: {reason}\n" if reason else ""

    if status == SellerStatus.APPROVED:
        subject = f"Your Enku Made shop '{shop_name}' is approved"
        body = (
            f"Hello {seller_name},\n\n"
            f"Welcome to Enku Made! Your artisan shop '{shop_name}' has been approved.\n"
            f"You can now manage your shop profile and publish handmade products:\n"
            f"{frontend_url}/seller\n"
        )
    elif status == SellerStatus.NEEDS_INFO:
        subject = f"More information needed for your Enku Made application ('{shop_name}')"
        body = (
            f"Hello {seller_name},\n\n"
            f"We reviewed '{shop_name}' and need a few more details before approval."
            f"{reason_block}\n"
            f"Update your application here:\n{frontend_url}/become-a-seller\n"
        )
    elif status == SellerStatus.REJECTED:
        subject = f"Update on your Enku Made seller application ('{shop_name}')"
        body = (
            f"Hello {seller_name},\n\n"
            f"Thank you for applying. Unfortunately we cannot approve '{shop_name}' right now."
            f"{reason_block}"
        )
    elif status == SellerStatus.SUSPENDED:
        subject = f"Important notice regarding your Enku Made shop ('{shop_name}')"
        body = (
            f"Hello {seller_name},\n\n"
            f"Your shop '{shop_name}' has been suspended and is hidden from the public marketplace."
            f"{reason_block}"
        )
    else:
        return None

    safe_mailer_send(mailer, to=to_email, subject=subject, text_body=body)
    return subject, body


def send_product_moderation_email(
    mailer: Mailer,
    *,
    to_email: str,
    seller_name: str,
    product_title: str,
    status: ProductStatus,
    reason: str | None = None,
) -> tuple[str, str] | None:
    frontend_url = get_settings().frontend_url.rstrip("/")
    reason_block = f"\nModeration note: {reason}\n" if reason else ""

    if status == ProductStatus.PUBLISHED:
        subject = f"Your listing '{product_title}' is now live on Enku Made"
        body = (
            f"Hello {seller_name},\n\n"
            f"Your handmade product '{product_title}' has been approved and published.\n"
            f"Manage your listings at {frontend_url}/seller/products\n"
        )
    elif status == ProductStatus.REJECTED:
        subject = f"Changes needed for your listing '{product_title}'"
        body = (
            f"Hello {seller_name},\n\n"
            f"Your listing '{product_title}' was not approved for publication."
            f"{reason_block}\n"
            f"You can edit and resubmit it at {frontend_url}/seller/products\n"
        )
    elif status == ProductStatus.PAUSED:
        subject = f"Your listing '{product_title}' was paused by moderation"
        body = (
            f"Hello {seller_name},\n\nYour listing '{product_title}' has been paused.{reason_block}"
        )
    else:
        return None

    safe_mailer_send(mailer, to=to_email, subject=subject, text_body=body)
    return subject, body


def send_order_paid_emails(
    mailer: Mailer,
    *,
    order_number: str,
    customer_email: str,
    customer_name: str,
    total_etb_formatted: str,
    seller_recipients: list[tuple[str, str]],
) -> None:
    frontend_url = get_settings().frontend_url.rstrip("/")
    safe_mailer_send(
        mailer,
        to=customer_email,
        subject=f"Order confirmed: {order_number}",
        text_body=(
            f"Hello {customer_name},\n\n"
            f"We verified your payment of {total_etb_formatted} for order {order_number}.\n"
            f"Track your order status anytime at:\n{frontend_url}/account/orders\n"
        ),
    )

    seen_emails: set[str] = set()
    for seller_email, shop_name in seller_recipients:
        if seller_email in seen_emails:
            continue
        seen_emails.add(seller_email)
        safe_mailer_send(
            mailer,
            to=seller_email,
            subject=f"New paid order {order_number} for {shop_name}",
            text_body=(
                f"Hello {shop_name},\n\n"
                f"You have a new paid order ({order_number}) ready to accept and prepare:\n"
                f"{frontend_url}/seller/orders\n"
            ),
        )


def send_item_status_email(
    mailer: Mailer,
    *,
    to_email: str,
    customer_name: str,
    order_number: str,
    item_title: str,
    new_status: ItemStatus,
    tracking_ref: str | None = None,
) -> None:
    frontend_url = get_settings().frontend_url.rstrip("/")
    tracking_line = f"\nTracking reference: {tracking_ref}\n" if tracking_ref else ""
    safe_mailer_send(
        mailer,
        to=to_email,
        subject=f"Order {order_number} update: {item_title} is {new_status}",
        text_body=(
            f"Hello {customer_name},\n\n"
            f"Your item '{item_title}' in order {order_number} is now marked {new_status}."
            f"{tracking_line}\n"
            f"View full fulfilment details at:\n{frontend_url}/account/orders\n"
        ),
    )


def send_refund_status_email(
    mailer: Mailer,
    *,
    to_email: str,
    customer_name: str,
    order_number: str,
    amount_formatted: str,
    status: RefundStatus,
) -> None:
    frontend_url = get_settings().frontend_url.rstrip("/")
    safe_mailer_send(
        mailer,
        to=to_email,
        subject=f"Refund update for order {order_number}: {status}",
        text_body=(
            f"Hello {customer_name},\n\n"
            f"Your refund of {amount_formatted} for order {order_number} is now {status}.\n"
            f"View your order details at:\n{frontend_url}/account/orders\n"
        ),
    )


def send_enquiry_reply_email(
    mailer: Mailer,
    *,
    to_email: str,
    customer_name: str,
    shop_name: str,
    reply_text: str,
) -> None:
    safe_mailer_send(
        mailer,
        to=to_email,
        subject=f"Reply from {shop_name} on Enku Made",
        text_body=(
            f"Hello {customer_name},\n\n{shop_name} replied to your enquiry:\n\n{reply_text}\n"
        ),
    )

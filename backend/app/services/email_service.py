import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from html import escape
from urllib.parse import quote

import certifi

logger = logging.getLogger(__name__)

BRAND_NAME = "DressSync"
BRAND_TAGLINE = "AI-powered fashion & accessories"
INK = "#0F1020"
VIOLET = "#7C4DFF"
MUTED = "#6B7080"


class EmailConfigurationError(RuntimeError):
    pass


class EmailDeliveryError(RuntimeError):
    pass


def _get_smtp_settings() -> tuple[str, int, str, str, str, str]:
    required = (
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USERNAME",
        "SMTP_PASSWORD",
        "SMTP_FROM_EMAIL",
        "FRONTEND_URL",
    )
    missing = [key for key in required if not os.getenv(key)]
    if missing:
        names = ", ".join(missing)
        raise EmailConfigurationError(
            f"Email delivery is not configured. Set: {names}."
        )

    try:
        port = int(os.environ["SMTP_PORT"])
    except ValueError as exc:
        raise EmailConfigurationError("SMTP_PORT must be a valid port number.") from exc

    if not 1 <= port <= 65535:
        raise EmailConfigurationError("SMTP_PORT must be between 1 and 65535.")

    return (
        os.environ["SMTP_HOST"],
        port,
        os.environ["SMTP_USERNAME"],
        os.environ["SMTP_PASSWORD"],
        os.environ["SMTP_FROM_EMAIL"],
        os.environ["FRONTEND_URL"].rstrip("/"),
    )


def require_email_configuration() -> None:
    _get_smtp_settings()


def _from_header(sender: str) -> str:
    return sender if "<" in sender else f"{BRAND_NAME} <{sender}>"


def send_email(recipient: str, subject: str, body: str, html: str | None = None) -> None:
    host, port, username, password, sender, _ = _get_smtp_settings()
    message = EmailMessage()
    message["From"] = _from_header(sender)
    message["To"] = recipient
    message["Subject"] = subject
    message.set_content(body)
    if html:
        message.add_alternative(html, subtype="html")

    try:
        context = ssl.create_default_context(cafile=certifi.where())
        if port == 465:
            with smtplib.SMTP_SSL(host, port, timeout=10, context=context) as server:
                server.login(username, password)
                server.send_message(message)
        else:
            with smtplib.SMTP(host, port, timeout=10) as server:
                server.ehlo()
                server.starttls(context=context)
                server.ehlo()
                server.login(username, password)
                server.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise EmailDeliveryError(
            "Email could not be sent. Check SMTP settings and try again."
        ) from exc


def _layout(title: str, inner_html: str) -> str:
    """Table-based layout (works in Gmail/Outlook). The wordmark is text so it
    renders everywhere; set EMAIL_LOGO_URL to a PNG export of the official
    logo to show the image instead (most mail clients block SVG)."""
    logo_url = os.getenv("EMAIL_LOGO_URL", "").strip()
    if logo_url:
        brand = (
            f'<img src="{escape(logo_url, quote=True)}" alt="{BRAND_NAME}" height="36" '
            'style="display:block;border:0;height:36px;width:auto">'
        )
    else:
        brand = (
            f'<span style="font-size:26px;font-weight:700;letter-spacing:-0.5px;color:{INK}">Dress'
            f'<span style="color:{VIOLET}">Sync</span></span>'
        )
    return f"""<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f4f8;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f8;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Helvetica,Arial,sans-serif;color:{INK};">
<tr><td style="padding:28px 32px 8px;">{brand}</td></tr>
<tr><td style="padding:8px 32px 0;"><h1 style="margin:0;font-size:22px;line-height:1.3;color:{INK};">{escape(title)}</h1></td></tr>
<tr><td style="padding:16px 32px 28px;font-size:15px;line-height:1.6;color:{INK};">{inner_html}</td></tr>
<tr><td style="padding:18px 32px;background:#fafafc;font-size:12px;color:{MUTED};">{BRAND_NAME} &middot; {BRAND_TAGLINE}</td></tr>
</table></td></tr></table></body></html>"""


def _button(url: str, label: str) -> str:
    return (
        f'<p style="margin:24px 0;"><a href="{escape(url, quote=True)}" '
        f'style="background:{INK};color:#ffffff;text-decoration:none;padding:12px 22px;'
        f'border-radius:8px;font-weight:600;display:inline-block;">{escape(label)}</a></p>'
    )


def send_verification_email(recipient: str, otp: str) -> None:
    html = _layout(
        "Verify your email",
        f"<p>Use this code to finish creating your {BRAND_NAME} account:</p>"
        f'<p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:20px 0;">{escape(otp)}</p>'
        f'<p style="color:{MUTED};">This code expires in 5 minutes. If you did not request it, you can ignore this email.</p>',
    )
    send_email(
        recipient,
        f"Verify your {BRAND_NAME} account",
        "Use this verification code to finish creating your "
        f"{BRAND_NAME} account: {otp}\n\nThis code expires in 5 minutes. "
        "If you did not request it, you can ignore this email.",
        html,
    )


def send_password_reset_email(recipient: str, token: str) -> None:
    _, _, _, _, _, frontend_url = _get_smtp_settings()
    reset_url = f"{frontend_url}/reset-password?token={quote(token, safe='')}"
    html = _layout(
        "Reset your password",
        "<p>We received a request to reset your password.</p>"
        + _button(reset_url, "Choose a new password")
        + f'<p style="color:{MUTED};">This link expires in 30 minutes and can only be used once. '
        "If you did not request a reset, you can ignore this email.</p>",
    )
    send_email(
        recipient,
        f"Reset your {BRAND_NAME} password",
        "Use this link to reset your password:\n\n"
        f"{reset_url}\n\nThis link expires in 30 minutes and can only be used once. "
        "If you did not request a reset, you can ignore this email.",
        html,
    )


def _inr(value) -> str:
    return f"₹{float(value):,.2f}"


def send_order_confirmation_email(
    recipient: str,
    customer_name: str,
    order_number: str,
    total_amount,
    items: list[dict],
) -> None:
    _, _, _, _, _, frontend_url = _get_smtp_settings()
    rows = "".join(
        f'<tr><td style="padding:6px 0;">{escape(i["name"])}'
        f'{" &middot; " + escape(i["variant"]) if i.get("variant") else ""} &times; {int(i["quantity"])}</td>'
        f'<td align="right" style="padding:6px 0;">{_inr(i["line_total"])}</td></tr>'
        for i in items
    )
    html = _layout(
        "Thank you, your order is confirmed",
        f"<p>Hi {escape(customer_name)}, we have received your payment for order "
        f"<strong>{escape(order_number)}</strong>.</p>"
        f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        f'style="border-top:1px solid #eee;border-bottom:1px solid #eee;margin:16px 0;">{rows}'
        f'<tr><td style="padding:10px 0;font-weight:700;">Total</td>'
        f'<td align="right" style="padding:10px 0;font-weight:700;">{_inr(total_amount)}</td></tr></table>'
        + _button(f"{frontend_url}/account?section=orders", "View your order"),
    )
    text_rows = "\n".join(
        f'- {i["name"]}{" (" + i["variant"] + ")" if i.get("variant") else ""} x {int(i["quantity"])}: {_inr(i["line_total"])}'
        for i in items
    )
    send_email(
        recipient,
        f"Your {BRAND_NAME} order {order_number} is confirmed",
        f"Hi {customer_name},\n\nThank you! We have received your payment for order "
        f"{order_number}.\n\n{text_rows}\n\nTotal: {_inr(total_amount)}\n\n"
        f"View your order: {frontend_url}/account?section=orders",
        html,
    )


_STATUS_COPY = {
    "approved": ("Your store has been approved", "Great news — you can now sign in and start listing products."),
    "rejected": ("Your seller application was not approved", "Unfortunately we could not approve your application at this time."),
    "suspended": ("Your seller account has been suspended", "Your listings are hidden while the account is suspended."),
}


def send_account_status_email(recipient: str, name: str, role_label: str, status: str, reason: str | None = None) -> None:
    title, line = _STATUS_COPY.get(status, ("Your account was updated", f"Status: {status}."))
    _, _, _, _, _, frontend_url = _get_smtp_settings()
    reason_html = f"<p><strong>Note from our team:</strong> {escape(reason)}</p>" if reason else ""
    action = (
        _button(f"{frontend_url}/seller/login", "Sign in to your store")
        if status == "approved" and role_label == "seller"
        else ""
    )
    html = _layout(title, f"<p>Hi {escape(name)},</p><p>{escape(line)}</p>{reason_html}{action}")
    send_email(
        recipient,
        f"{BRAND_NAME}: {title}",
        f"Hi {name},\n\n{line}\n" + (f"\nNote from our team: {reason}\n" if reason else ""),
        html,
    )


def safe_send(func, *args, **kwargs) -> bool:
    """Best-effort send for notifications that must never break a request."""
    try:
        func(*args, **kwargs)
        return True
    except (EmailConfigurationError, EmailDeliveryError):
        logger.warning("Notification email skipped (%s)", getattr(func, "__name__", "send"), exc_info=True)
        return False
    except Exception:
        logger.exception("Unexpected error while sending notification email")
        return False

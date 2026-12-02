import json
import os
import smtplib
import sqlite3
import urllib.request
from email.message import EmailMessage


def _send_email_if_configured(to_email: str, subject: str, body: str) -> str:
    host = os.environ.get("SMTP_HOST")
    user = os.environ.get("SMTP_USER")
    pwd = os.environ.get("SMTP_PASS")
    if not (host and user and pwd and to_email):
        return "QUEUED_DEMO"
    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = user
        msg["To"] = to_email
        msg.set_content(body)
        with smtplib.SMTP_SSL(host, int(os.environ.get("SMTP_PORT", "465")), timeout=5) as s:
            s.login(user, pwd)
            s.send_message(msg)
        return "SENT"
    except Exception:
        return "QUEUED_DEMO"


def _send_webhook_if_configured(env_key: str, payload: dict) -> str:
    url = os.environ.get(env_key)
    if not url:
        return "QUEUED_DEMO"
    try:
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=4):
            return "SENT"
    except Exception:
        return "QUEUED_DEMO"


def dispatch_order_alerts(
    conn: sqlite3.Connection,
    order_id: int,
    total_amount: float,
    payment_method: str,
    distributor_items: dict[int, list[str]],
):
    # 1. Alert Admin across Portal, WhatsApp, Email, SMS
    admin = conn.execute("SELECT id, email, phone FROM users WHERE role = 'admin' LIMIT 1").fetchone()
    if admin:
        admin_msg = f"New BuyMeCart Order #{order_id} (₹{total_amount}, {payment_method})."
        channels = [
            ("PORTAL", admin["email"], "SENT"),
            ("WHATSAPP", admin["phone"] or "admin-whatsapp", _send_webhook_if_configured("WHATSAPP_WEBHOOK_URL", {"to": admin["phone"], "text": admin_msg})),
            ("EMAIL", admin["email"], _send_email_if_configured(admin["email"], f"New Order #{order_id}", admin_msg)),
            ("SMS", admin["phone"] or "admin-sms", _send_webhook_if_configured("SMS_WEBHOOK_URL", {"to": admin["phone"], "text": admin_msg})),
        ]
        for ch, contact, st in channels:
            conn.execute(
                """
                INSERT INTO alerts (order_id, recipient_role, recipient_id, channel, recipient_contact, message, status, is_read)
                VALUES (?, 'admin', ?, ?, ?, ?, ?, 0)
                """,
                (order_id, admin["id"], ch, contact or "", admin_msg, st),
            )

    # 2. Alert each respective Distributor across Portal, WhatsApp, Email, SMS
    for dist_id, item_labels in distributor_items.items():
        dist = conn.execute("SELECT id, email, phone FROM users WHERE id = ?", (dist_id,)).fetchone()
        if not dist:
            continue
        dist_msg = f"Order #{order_id} ready to pack: {', '.join(item_labels)} ({payment_method})."
        channels = [
            ("PORTAL", dist["email"], "SENT"),
            ("WHATSAPP", dist["phone"] or "partner-whatsapp", _send_webhook_if_configured("WHATSAPP_WEBHOOK_URL", {"to": dist["phone"], "text": dist_msg})),
            ("EMAIL", dist["email"], _send_email_if_configured(dist["email"], f"New Fulfillment Order #{order_id}", dist_msg)),
            ("SMS", dist["phone"] or "partner-sms", _send_webhook_if_configured("SMS_WEBHOOK_URL", {"to": dist["phone"], "text": dist_msg})),
        ]
        for ch, contact, st in channels:
            conn.execute(
                """
                INSERT INTO alerts (order_id, recipient_role, recipient_id, channel, recipient_contact, message, status, is_read)
                VALUES (?, 'distributor', ?, ?, ?, ?, ?, 0)
                """,
                (order_id, dist["id"], ch, contact or "", dist_msg, st),
            )

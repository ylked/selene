"""Reminders: deciding what is due (pure), and delivering it (Web Push, e-mail)."""

from __future__ import annotations

import base64
import json
import logging
import smtplib
import ssl
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from email.message import EmailMessage
from email.utils import parseaddr

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import Settings
from .models import AppConfig, DayLog, NotificationLog, PushSubscription, User, UserSettings
from .predictions import Prediction

log = logging.getLogger("selene.notify")

MESSAGES: dict[str, dict[str, tuple[str, str]]] = {
    "fr": {
        "period_upcoming": ("Règles bientôt", "Vos règles devraient commencer dans {n} jour(s)."),
        "period_today": ("Règles prévues aujourd'hui", "Vos règles devraient commencer aujourd'hui."),
        "period_late": ("Règles en retard", "Vos règles ont {n} jour(s) de retard. Pensez à les noter."),
        "fertile": ("Fenêtre fertile", "Votre fenêtre fertile commence aujourd'hui."),
        "pill": ("Pilule", "N'oubliez pas votre pilule."),
        "daily_log": ("Journal du jour", "Comment vous sentez-vous aujourd'hui ?"),
        "test": ("Selene", "Les notifications fonctionnent."),
        "discreet": ("Selene", "Vous avez un rappel."),
        "partner_upcoming": (
            "Règles de {name} bientôt",
            "Les règles de {name} devraient commencer dans {n} jour(s).",
        ),
        "partner_today": ("Règles de {name}", "Les règles de {name} devraient commencer aujourd'hui."),
        "partner_started": ("Règles de {name}", "{name} a noté le début de ses règles."),
    },
    "en": {
        "period_upcoming": ("Period coming soon", "Your period is expected in {n} day(s)."),
        "period_today": ("Period expected today", "Your period is expected to start today."),
        "period_late": ("Period late", "Your period is {n} day(s) late. Remember to log it."),
        "fertile": ("Fertile window", "Your fertile window starts today."),
        "pill": ("Pill", "Don't forget your pill."),
        "daily_log": ("Daily check-in", "How are you feeling today?"),
        "test": ("Selene", "Notifications are working."),
        "discreet": ("Selene", "You have a reminder."),
        "partner_upcoming": ("{name}'s period soon", "{name}'s period is expected in {n} day(s)."),
        "partner_today": ("{name}'s period", "{name}'s period is expected to start today."),
        "partner_started": ("{name}'s period", "{name} logged the start of their period."),
    },
}


@dataclass(frozen=True)
class Due:
    kind: str
    ref_date: date
    n: int = 0
    url: str = "/"
    msg: str = ""  # message key when it differs from kind (partner reminders carry the share id in kind)
    name: str = ""


def message(
    locale: str, due_kind: str, n: int = 0, discreet: bool = False, name: str = ""
) -> tuple[str, str]:
    m = MESSAGES.get(locale, MESSAGES["en"])
    title, body = m["discreet"] if discreet and due_kind != "test" else m[due_kind]
    if locale == "fr" and name[:1].lower() in "aeiouyàâäéèêëîïôöùûü" and name:
        title, body = (x.replace("de {name}", "d’{name}") for x in (title, body))  # « règles d’Alice »
    return title.format(n=n, name=name), body.format(n=n, name=name)


def _at_or_after(now_local: datetime, hhmm: str) -> bool:
    h, m = (int(x) for x in hhmm.split(":"))
    return (now_local.hour, now_local.minute) >= (h, m)


def due_reminders(
    s: UserSettings, pred: Prediction, now_local: datetime, logged_today: bool, pill_taken_today: bool
) -> list[Due]:
    """Everything that should have been sent today by `now_local`. De-duplication is done by the caller
    (one NotificationLog row per kind and reference date)."""
    today = now_local.date()
    out: list[Due] = []
    general = _at_or_after(now_local, s.notify_time)

    if pred.next_period_start and general and not pred.period_ongoing:
        days = (pred.next_period_start - today).days
        if s.notify_period_upcoming and pred.late_days == 0:
            if days == s.period_upcoming_days:
                out.append(Due("period_upcoming", pred.next_period_start, days, "/"))
            elif days == 0:
                out.append(Due("period_today", pred.next_period_start, 0, "/"))
        if s.notify_period_late and pred.late_days in (2, 5):
            out.append(Due("period_late", today, pred.late_days, "/"))

    if s.notify_fertile and general and pred.fertile_start == today:
        out.append(Due("fertile", today, 0, "/"))

    if s.track_pill and s.notify_pill and not pill_taken_today and _at_or_after(now_local, s.pill_time):
        out.append(Due("pill", today, 0, f"/log/{today.isoformat()}"))

    if s.notify_daily_log and not logged_today and _at_or_after(now_local, s.daily_log_time):
        out.append(Due("daily_log", today, 0, f"/log/{today.isoformat()}"))
    return out


def partner_reminders(
    viewer: UserSettings, pred: Prediction, owner_today: date, now_local: datetime, share_id: str, name: str
) -> list[Due]:
    """Reminders for someone following a shared cycle: period expected soon / today, and period started.
    `pred` is the owner's prediction for the owner's local day; timing follows the viewer's settings."""
    if pred.hormonal or pred.pregnant or not _at_or_after(now_local, viewer.notify_time):
        return []
    out: list[Due] = []
    if pred.period_ongoing:
        start = pred.last_period_start
        if start is not None and 0 <= (owner_today - start).days <= 1:
            out.append(Due(f"partner_started:{share_id}", start, 0, "/", "partner_started", name))
    elif pred.next_period_start and pred.late_days == 0:
        days = (pred.next_period_start - owner_today).days
        kinds = {viewer.period_upcoming_days: "partner_upcoming", 0: "partner_today"}
        if kind := kinds.get(days, ""):
            out.append(Due(f"{kind}:{share_id}", pred.next_period_start, days, "/", kind, name))
    return out


# ---------------------------------------------------------------- VAPID keys
def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def generate_vapid() -> tuple[str, str]:
    key = ec.generate_private_key(ec.SECP256R1())
    priv = _b64(key.private_numbers().private_value.to_bytes(32, "big"))
    pub = _b64(
        key.public_key().public_bytes(
            serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
        )
    )
    return priv, pub


def vapid_keys(db: Session, settings: Settings) -> tuple[str, str]:
    """(private, public) from the environment, else generated once and stored in the database."""
    if settings.vapid_private_key and settings.vapid_public_key:
        return settings.vapid_private_key, settings.vapid_public_key
    priv = db.get(AppConfig, "vapid_private")
    pub = db.get(AppConfig, "vapid_public")
    if priv and pub:
        return priv.value, pub.value
    p, q = generate_vapid()
    db.add_all([AppConfig(key="vapid_private", value=p), AppConfig(key="vapid_public", value=q)])
    try:
        db.commit()
    except IntegrityError:  # generated concurrently by another process
        db.rollback()
        return db.get(AppConfig, "vapid_private").value, db.get(AppConfig, "vapid_public").value  # type: ignore[union-attr]
    return p, q


# ---------------------------------------------------------------- delivery
def send_push(db: Session, settings: Settings, user: User, title: str, body: str, url: str, tag: str) -> int:
    from py_vapid import Vapid02
    from pywebpush import WebPushException, webpush

    priv, _ = vapid_keys(db, settings)
    vapid = Vapid02.from_raw(priv.encode())
    payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag})
    sent = 0
    subs = list(db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id)))
    for sub in subs:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=payload,
                vapid_private_key=vapid,
                vapid_claims={"sub": _vapid_subject(settings)},
                ttl=12 * 3600,
                timeout=10,
            )
            sub.last_success = datetime.now(UTC)
            sent += 1
        except WebPushException as e:
            status = getattr(e.response, "status_code", None)
            if status in (404, 410):  # subscription gone
                db.delete(sub)
            else:
                log.warning("push failed (%s) for subscription %s", status, sub.id)
        except Exception:  # network errors etc.  # noqa: BLE001
            log.exception("push error for subscription %s", sub.id)
    db.commit()
    return sent


def _vapid_subject(settings: Settings) -> str:
    _, addr = parseaddr(settings.smtp_from)
    return f"mailto:{addr}" if settings.smtp_enabled and "@" in addr else settings.origin


def send_email(settings: Settings, to: str, subject: str, body: str) -> bool:
    if not settings.smtp_enabled or not to:
        return False
    msg = EmailMessage()
    msg["From"] = settings.smtp_from
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(f"{body}\n\n{settings.app_base_url}\n")
    ctx = ssl.create_default_context()
    try:
        if settings.smtp_security == "ssl":
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=ctx, timeout=15) as s:
                _login_send(s, settings, msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as s:
                if settings.smtp_security == "starttls":
                    s.starttls(context=ctx)
                _login_send(s, settings, msg)
        return True
    except (smtplib.SMTPException, OSError):
        log.exception("e-mail delivery failed")
        return False


def _login_send(s: smtplib.SMTP, settings: Settings, msg: EmailMessage) -> None:
    if settings.smtp_user:
        s.login(settings.smtp_user, settings.smtp_password)
    s.send_message(msg)


def deliver(db: Session, settings: Settings, user: User, due: Due) -> bool:
    """Send one reminder once. Returns True when it was recorded as sent."""
    entry = NotificationLog(user_id=user.id, kind=due.kind, ref_date=due.ref_date)
    db.add(entry)
    try:
        db.commit()  # claim first: the unique constraint guarantees at-most-once delivery
    except IntegrityError:
        db.rollback()
        return False
    s = user.settings
    title, body = message(s.locale, due.msg or due.kind, due.n, s.discreet_notifications, due.name)
    pushed = send_push(db, settings, user, title, body, due.url, due.msg or due.kind)
    if s.email_notifications and user.email and pushed == 0:  # fallback when no device got it
        send_email(settings, user.email, title, body)
    return True


def day_state(db: Session, user_id: str, day: date) -> tuple[bool, bool]:
    log_ = db.scalar(select(DayLog).where(DayLog.user_id == user_id, DayLog.date == day))
    return log_ is not None, bool(log_ and log_.pill_taken)


def cleanup_log(db: Session, keep_days: int = 120) -> None:
    from sqlalchemy import delete

    cutoff = datetime.now(UTC).date() - timedelta(days=keep_days)
    db.execute(delete(NotificationLog).where(NotificationLog.ref_date < cutoff))
    db.commit()

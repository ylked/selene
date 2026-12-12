from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from app import notify
from app.models import NotificationLog, Period, User, UserSettings
from app.notify import due_reminders, generate_vapid, message
from app.predictions import PeriodSpan, predict

TZ = ZoneInfo("Europe/Zurich")


def settings(**kw):
    base = dict(
        notify_time="09:00",
        notify_period_upcoming=True,
        period_upcoming_days=2,
        notify_period_late=True,
        notify_fertile=True,
        track_pill=True,
        notify_pill=True,
        pill_time="21:00",
        notify_daily_log=True,
        daily_log_time="20:00",
        locale="en",
        discreet_notifications=False,
    )
    base.update(kw)
    return SimpleNamespace(**base)


def regular_pred(today: date):
    periods = [
        PeriodSpan(date(2026, 1, 1), date(2026, 1, 5)),
        PeriodSpan(date(2026, 1, 29), date(2026, 2, 2)),
    ]
    return predict(periods, today)  # next period 2026-02-26, fertile 02-07..02-13 then 03-07..


def kinds(dues):
    return {d.kind for d in dues}


def test_period_upcoming_only_after_notify_time():
    now = datetime(2026, 2, 24, 8, 0, tzinfo=TZ)
    assert "period_upcoming" not in kinds(
        due_reminders(settings(), regular_pred(now.date()), now, True, True)
    )
    now = now.replace(hour=9, minute=1)
    dues = due_reminders(settings(), regular_pred(now.date()), now, True, True)
    assert "period_upcoming" in kinds(dues)
    assert [d.n for d in dues if d.kind == "period_upcoming"] == [2]


def test_period_today_and_late():
    now = datetime(2026, 2, 26, 10, 0, tzinfo=TZ)
    assert "period_today" in kinds(due_reminders(settings(), regular_pred(now.date()), now, True, True))
    now = datetime(2026, 2, 28, 10, 0, tzinfo=TZ)
    assert "period_late" in kinds(due_reminders(settings(), regular_pred(now.date()), now, True, True))
    now = datetime(2026, 3, 1, 10, 0, tzinfo=TZ)  # 3 days late: no reminder that day
    assert "period_late" not in kinds(due_reminders(settings(), regular_pred(now.date()), now, True, True))


def test_fertile_reminder_respects_setting():
    # 2 cycles of history: ovulation 02-12, window widened by 2 days -> opens 02-05
    now = datetime(2026, 2, 5, 10, 0, tzinfo=TZ)
    assert "fertile" in kinds(due_reminders(settings(), regular_pred(now.date()), now, True, True))
    assert "fertile" not in kinds(
        due_reminders(settings(notify_fertile=False), regular_pred(now.date()), now, True, True)
    )


def test_pill_and_daily_log():
    now = datetime(2026, 2, 10, 21, 30, tzinfo=TZ)
    pred = regular_pred(now.date())
    assert {"pill", "daily_log"} <= kinds(due_reminders(settings(), pred, now, False, False))
    assert kinds(due_reminders(settings(), pred, now, True, True)) & {"pill", "daily_log"} == set()
    assert "pill" not in kinds(due_reminders(settings(track_pill=False), pred, now, False, False))


def test_no_reminders_without_data():
    now = datetime(2026, 2, 10, 10, 0, tzinfo=TZ)
    assert (
        due_reminders(
            settings(notify_daily_log=False, notify_pill=False), predict([], now.date()), now, False, False
        )
        == []
    )


def test_messages_localised_and_discreet():
    assert message("fr", "period_upcoming", 2)[1] == "Vos règles devraient commencer dans 2 jour(s)."
    assert message("en", "pill")[0] == "Pill"
    assert message("en", "period_late", 3, discreet=True) == ("Selene", "You have a reminder.")
    assert message("de", "pill")[0] == "Pill"  # unknown locale falls back to English
    for loc in ("fr", "en"):
        assert set(notify.MESSAGES[loc]) == set(notify.MESSAGES["en"])


def test_vapid_keys_format():
    priv, pub = generate_vapid()
    import base64

    assert len(base64.urlsafe_b64decode(pub + "==")) == 65
    assert len(base64.urlsafe_b64decode(priv + "==")) == 32


def test_vapid_keys_persisted_once(db):
    s = SimpleNamespace(vapid_private_key="", vapid_public_key="")
    a = notify.vapid_keys(db, s)
    b = notify.vapid_keys(db, s)
    assert a == b


def test_worker_delivers_once(db, monkeypatch):
    from app import worker

    sent = []
    monkeypatch.setattr(
        notify, "send_push", lambda db, st, user, title, body, url, tag: sent.append(tag) or 1
    )
    monkeypatch.setattr(worker, "deliver", notify.deliver)
    user = User(sub="w", email="w@example.test")
    user.settings = UserSettings(timezone="Europe/Zurich", notify_daily_log=True, daily_log_time="20:00")
    db.add(user)
    db.flush()
    db.add(Period(user_id=user.id, start_date=date(2026, 1, 29), end_date=date(2026, 2, 2)))
    db.commit()
    now = datetime(2026, 2, 10, 19, 30, tzinfo=UTC)  # 20:30 in Zurich
    assert worker.run_once(db, now) == 1
    assert worker.run_once(db, now + timedelta(minutes=1)) == 0
    assert sent == ["daily_log"]
    assert db.query(NotificationLog).count() == 1


def test_real_push_payload_is_encrypted(db, monkeypatch):
    """Exercise pywebpush end-to-end against a fake push service."""
    import base64

    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    from app.config import get_settings
    from app.models import PushSubscription

    ua_key = ec.generate_private_key(ec.SECP256R1())
    p256dh = (
        base64.urlsafe_b64encode(
            ua_key.public_key().public_bytes(
                serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
            )
        )
        .rstrip(b"=")
        .decode()
    )
    user = User(sub="p", email=None)
    user.settings = UserSettings()
    db.add(user)
    db.flush()
    db.add(
        PushSubscription(
            user_id=user.id,
            endpoint="https://push.example/send/1",
            p256dh=p256dh,
            auth="AAAAAAAAAAAAAAAAAAAAAA",
        )
    )
    db.commit()

    captured = {}

    class Resp:
        status_code = 201
        text = ""
        headers: dict = {}

    def fake_post(url, data=None, headers=None, timeout=None, **kw):
        captured.update(url=url, data=data, headers=headers)
        return Resp()

    import requests

    monkeypatch.setattr(requests, "post", fake_post)
    n = notify.send_push(db, get_settings(), user, "Title", "secret body", "/", "test")
    assert n == 1
    assert captured["url"] == "https://push.example/send/1"
    assert b"secret body" not in captured["data"]  # payload is encrypted (aes128gcm)
    assert captured["headers"]["Authorization"].startswith("vapid t=")


def test_gone_subscription_removed(db, monkeypatch):
    from app.config import get_settings
    from app.models import PushSubscription

    user = User(sub="g")
    user.settings = UserSettings()
    db.add(user)
    db.flush()
    priv, pub = generate_vapid()
    db.add(
        PushSubscription(
            user_id=user.id, endpoint="https://push.example/gone", p256dh=pub, auth="AAAAAAAAAAAAAAAAAAAAAA"
        )
    )
    db.commit()

    class Resp:
        status_code = 410
        text = "gone"
        reason = "Gone"
        headers: dict = {}

    import requests

    monkeypatch.setattr(requests, "post", lambda *a, **k: Resp())
    assert notify.send_push(db, get_settings(), user, "t", "b", "/", "x") == 0
    assert db.query(PushSubscription).count() == 0


def test_no_fertile_reminder_with_hormonal_contraception():
    periods = [
        PeriodSpan(date(2026, 1, 1), date(2026, 1, 5)),
        PeriodSpan(date(2026, 1, 29), date(2026, 2, 2)),
    ]
    now = datetime(2026, 2, 5, 10, 0, tzinfo=TZ)
    pred = predict(periods, now.date(), hormonal=True)
    assert "fertile" not in kinds(due_reminders(settings(), pred, now, True, True))


def test_no_late_reminder_when_pregnant():
    from app.predictions import Signals

    periods = [
        PeriodSpan(date(2026, 1, 1), date(2026, 1, 5)),
        PeriodSpan(date(2026, 1, 29), date(2026, 2, 2)),
    ]
    now = datetime(2026, 2, 28, 10, 0, tzinfo=TZ)
    pred = predict(periods, now.date(), signals=Signals(pregnancy_positive={date(2026, 2, 27)}))
    assert kinds(due_reminders(settings(), pred, now, True, True)) & {"period_late", "period_today"} == set()

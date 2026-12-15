"""Reminder worker: runs in its own container, checks every user once a minute."""

from __future__ import annotations

import logging
import signal
import time
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_sessionmaker
from .models import Share, User
from .notify import cleanup_log, day_state, deliver, due_reminders, partner_reminders, vapid_keys
from .service import prediction_for, user_today

log = logging.getLogger("selene.worker")
_running = True


def run_once(db: Session, now: datetime | None = None) -> int:
    settings = get_settings()
    now = now or datetime.now(UTC)
    sent = 0
    for user in db.scalars(select(User)):
        s = user.settings
        if s is None or not s.tracks_cycle:  # partner-only accounts have nothing of their own to remind
            continue
        try:
            now_local = now.astimezone(ZoneInfo(s.timezone or "UTC"))
            pred, _, _ = prediction_for(db, user, now_local.date())
            logged, pill = day_state(db, user.id, now_local.date())
            for due in due_reminders(s, pred, now_local, logged, pill):
                if deliver(db, settings, user, due):
                    sent += 1
        except Exception:  # one user's failure must not stop the others  # noqa: BLE001
            db.rollback()
            log.exception("reminder check failed for user %s", user.id)
    sent += _partner_run(db, now)
    return sent


def _partner_run(db: Session, now: datetime) -> int:
    settings = get_settings()
    sent = 0
    shares = list(db.scalars(select(Share).where(Share.viewer_id.is_not(None), Share.notify.is_(True))))
    for share in shares:
        try:
            owner, viewer = share.owner, share.viewer
            if viewer is None or viewer.settings is None or owner.settings is None:
                continue
            owner_today = user_today(owner.settings, now)
            pred, _, _ = prediction_for(db, owner, owner_today)
            now_local = now.astimezone(ZoneInfo(viewer.settings.timezone or "UTC"))
            name = owner.name or "?"
            for due in partner_reminders(viewer.settings, pred, owner_today, now_local, share.id, name):
                if deliver(db, settings, viewer, due):
                    sent += 1
        except Exception:  # noqa: BLE001
            db.rollback()
            log.exception("partner reminder check failed for share %s", share.id)
    return sent


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = get_settings()

    def stop(*_):
        global _running
        _running = False

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    Session_ = get_sessionmaker()
    with Session_() as db:
        vapid_keys(db, settings)
    log.info("worker started, interval %ss", settings.worker_interval_seconds)
    last_cleanup = 0.0
    while _running:
        started = time.monotonic()
        with Session_() as db:
            try:
                n = run_once(db)
                if n:
                    log.info("sent %d reminder(s)", n)
                if started - last_cleanup > 86400:
                    cleanup_log(db)
                    last_cleanup = started
            except Exception:  # noqa: BLE001
                log.exception("worker iteration failed")
        while _running and time.monotonic() - started < settings.worker_interval_seconds:
            time.sleep(1)


if __name__ == "__main__":
    main()

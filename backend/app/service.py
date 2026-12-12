from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import DayLog, Period, User, UserSettings
from .predictions import PeriodSpan, Prediction, Signals, predict

FERTILE_MUCUS = ("watery", "egg_white")


def user_today(settings: UserSettings, now: datetime | None = None) -> date:
    tz = ZoneInfo(settings.timezone or "UTC")
    return (now.astimezone(tz) if now else datetime.now(tz)).date()


def load_periods(db: Session, user_id: str) -> list[Period]:
    return list(db.scalars(select(Period).where(Period.user_id == user_id).order_by(Period.start_date)))


def spans(periods: list[Period]) -> list[PeriodSpan]:
    return [PeriodSpan(p.start_date, p.end_date) for p in periods]


def load_signals(db: Session, user_id: str, since: date) -> Signals:
    sig = Signals()
    rows = db.execute(
        select(
            DayLog.date,
            DayLog.temperature,
            DayLog.temp_disturbed,
            DayLog.ovulation_test,
            DayLog.mucus,
            DayLog.pregnancy_test,
        ).where(DayLog.user_id == user_id, DayLog.date >= since)
    )
    for d, temp, disturbed, lh, mucus, preg in rows:
        if temp is not None:
            sig.temps[d] = temp
            if disturbed:
                sig.disturbed.add(d)
        if lh == "positive":
            sig.lh_positive.add(d)
        if mucus in FERTILE_MUCUS:
            sig.fertile_mucus.add(d)
        if preg in ("positive", "faint"):
            sig.pregnancy_positive.add(d)
    return sig


def prediction_for(
    db: Session, user: User, today: date | None = None
) -> tuple[Prediction, list[Period], Signals]:
    s = user.settings
    today = today or user_today(s)
    periods = load_periods(db, user.id)
    # signals over ~1 year: enough for personal luteal phases from past cycles
    signals = load_signals(db, user.id, today - timedelta(days=400))
    pred = predict(
        spans(periods),
        today,
        default_cycle=s.cycle_length,
        default_period=s.period_length,
        luteal=s.luteal_length,
        signals=signals,
        hormonal=s.hormonal_contraception,
        goal=s.goal,
    )
    return pred, periods, signals

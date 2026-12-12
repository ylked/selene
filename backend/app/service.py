from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import DayLog, Period, User, UserSettings
from .predictions import PeriodSpan, Prediction, predict


def user_today(settings: UserSettings, now: datetime | None = None) -> date:
    tz = ZoneInfo(settings.timezone or "UTC")
    return (now.astimezone(tz) if now else datetime.now(tz)).date()


def load_periods(db: Session, user_id: str) -> list[Period]:
    return list(db.scalars(select(Period).where(Period.user_id == user_id).order_by(Period.start_date)))


def spans(periods: list[Period]) -> list[PeriodSpan]:
    return [PeriodSpan(p.start_date, p.end_date) for p in periods]


def load_temps(db: Session, user_id: str, since: date) -> dict[date, float]:
    rows = db.execute(
        select(DayLog.date, DayLog.temperature).where(
            DayLog.user_id == user_id, DayLog.date >= since, DayLog.temperature.is_not(None)
        )
    )
    return {d: t for d, t in rows}


def prediction_for(db: Session, user: User, today: date | None = None) -> tuple[Prediction, list[Period]]:
    s = user.settings
    today = today or user_today(s)
    periods = load_periods(db, user.id)
    temps = load_temps(db, user.id, today - timedelta(days=100))
    pred = predict(
        spans(periods),
        today,
        default_cycle=s.cycle_length,
        default_period=s.period_length,
        luteal=s.luteal_length,
        temps=temps,
    )
    return pred, periods

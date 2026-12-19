"""Periods, daily logs, predictions, calendar and statistics."""

from __future__ import annotations

from collections import Counter
from dataclasses import asdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..insights import health_findings, symptom_patterns
from ..models import DayLog, Period, User
from ..predictions import OPEN_PERIOD_DAYS, build_cycles, day_markers
from ..schemas import DayLogIn, DayLogOut, PeriodIn, PeriodOut, PeriodsIn
from ..service import prediction_for, spans, user_today
from .sharing import data_owner

router = APIRouter(prefix="/api", tags=["tracking"])

MAX_RANGE_DAYS = 400
BLEEDING = ("light", "medium", "heavy")  # spotting alone never starts a period


def sync_period_from_flow(db: Session, user: User, day: date) -> None:
    """Keep periods consistent with logged bleeding: extend a period that touches `day`,
    otherwise start a new one there."""
    periods = list(db.scalars(select(Period).where(Period.user_id == user.id).order_by(Period.start_date)))
    for p in periods:
        end = p.end_date or (p.start_date + timedelta(days=OPEN_PERIOD_DAYS - 1))
        if p.start_date <= day <= end:
            return  # already inside a period
    for p in periods:
        if p.end_date is not None and timedelta(days=1) <= day - p.end_date <= timedelta(days=2):
            p.end_date = day  # bleeding continues the period
            return
        if timedelta(days=1) <= p.start_date - day <= timedelta(days=2):
            p.start_date = day  # period actually started earlier
            return
    today = user_today(user.settings)
    for p in periods:  # close an earlier open period, as when starting one explicitly
        if p.end_date is None and p.start_date < day:
            p.end_date = min(
                p.start_date + timedelta(days=user.settings.period_length - 1), day - timedelta(days=1)
            )
    # recent bleeding opens a period that is still ongoing; past bleeding is a one-day period to extend
    end = None if day >= today - timedelta(days=1) else day
    db.add(Period(user_id=user.id, start_date=day, end_date=end))
    db.flush()


def _check_range(start: date, end: date) -> None:
    if end < start or (end - start).days > MAX_RANGE_DAYS:
        raise HTTPException(422, f"invalid range (max {MAX_RANGE_DAYS} days)")


def _overlaps(db: Session, user_id: str, data: PeriodIn, exclude_id: str | None = None) -> bool:
    for p in db.scalars(select(Period).where(Period.user_id == user_id)):
        if p.id == exclude_id:
            continue
        a_start, a_end = data.start_date, data.end_date or data.start_date
        b_end = p.end_date or p.start_date
        if a_start <= b_end and p.start_date <= a_end:
            return True
    return False


def _own_period(db: Session, user: User, period_id: str) -> Period:
    p = db.get(Period, period_id)
    # same 404 for "missing" and "someone else's": no existence oracle
    if p is None or p.user_id != user.id:
        raise HTTPException(404, "period not found")
    return p


# ------------------------------------------------------------------ periods
@router.get("/periods", response_model=list[PeriodOut])
def list_periods(user: User = Depends(data_owner), db: Session = Depends(get_db)):
    return db.scalars(select(Period).where(Period.user_id == user.id).order_by(Period.start_date.desc()))


@router.post("/periods", response_model=PeriodOut, status_code=201)
def create_period(data: PeriodIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if data.start_date > user_today(user.settings) + timedelta(days=1):
        raise HTTPException(422, "start_date cannot be in the future")
    if _overlaps(db, user.id, data):
        raise HTTPException(409, "overlaps an existing period")
    # close a previous open period automatically
    for p in db.scalars(
        select(Period).where(
            Period.user_id == user.id, Period.end_date.is_(None), Period.start_date < data.start_date
        )
    ):
        p.end_date = min(
            p.start_date + timedelta(days=user.settings.period_length - 1),
            data.start_date - timedelta(days=1),
        )
    p = Period(user_id=user.id, start_date=data.start_date, end_date=data.end_date)
    db.add(p)
    db.commit()
    return p


@router.put("/periods", response_model=list[PeriodOut])
def replace_periods(data: PeriodsIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Set all periods at once (calendar edit mode). Periods whose start is unchanged keep their row."""
    wanted = sorted(data.periods, key=lambda p: p.start_date)
    limit = user_today(user.settings) + timedelta(days=1)
    for a, b in zip(wanted, wanted[1:], strict=False):
        if b.start_date <= (a.end_date or a.start_date):
            raise HTTPException(409, "periods overlap")
    if any(p.start_date > limit for p in wanted):
        raise HTTPException(422, "start_date cannot be in the future")
    existing = {p.start_date: p for p in db.scalars(select(Period).where(Period.user_id == user.id))}
    keep = {p.start_date for p in wanted}
    for start, row in existing.items():
        if start not in keep:
            db.delete(row)
    db.flush()  # free the (user, start) unique slots before inserting
    for p in wanted:
        row = existing.get(p.start_date)
        if row is None:
            db.add(Period(user_id=user.id, start_date=p.start_date, end_date=p.end_date))
        else:
            row.end_date = p.end_date
    db.commit()
    return db.scalars(select(Period).where(Period.user_id == user.id).order_by(Period.start_date.desc()))


@router.put("/periods/{period_id}", response_model=PeriodOut)
def update_period(
    period_id: str, data: PeriodIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    p = _own_period(db, user, period_id)
    if _overlaps(db, user.id, data, exclude_id=p.id):
        raise HTTPException(409, "overlaps an existing period")
    p.start_date, p.end_date = data.start_date, data.end_date
    db.commit()
    return p


@router.delete("/periods/{period_id}", status_code=204)
def delete_period(period_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(_own_period(db, user, period_id))
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ daily logs
@router.get("/logs", response_model=list[DayLogOut])
def list_logs(
    start: date = Query(alias="from"),
    end: date = Query(alias="to"),
    user: User = Depends(data_owner),
    db: Session = Depends(get_db),
):
    _check_range(start, end)
    return db.scalars(
        select(DayLog)
        .where(DayLog.user_id == user.id, DayLog.date >= start, DayLog.date <= end)
        .order_by(DayLog.date)
    )


@router.get("/logs/{day}", response_model=DayLogOut | None)
def get_log(day: date, user: User = Depends(data_owner), db: Session = Depends(get_db)):
    return db.scalar(select(DayLog).where(DayLog.user_id == user.id, DayLog.date == day))


@router.put("/logs/{day}", response_model=DayLogOut)
def put_log(day: date, data: DayLogIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if day > user_today(user.settings) + timedelta(days=1):
        raise HTTPException(422, "cannot log future days")
    log = db.scalar(select(DayLog).where(DayLog.user_id == user.id, DayLog.date == day))
    if log is None:
        log = DayLog(user_id=user.id, date=day)
        db.add(log)
    for k, v in data.model_dump().items():
        setattr(log, k, v)
    if data.flow in BLEEDING:
        sync_period_from_flow(db, user, day)
    db.commit()
    return log


@router.delete("/logs/{day}", status_code=204)
def delete_log(day: date, user: User = Depends(current_user), db: Session = Depends(get_db)):
    log = db.scalar(select(DayLog).where(DayLog.user_id == user.id, DayLog.date == day))
    if log is not None:
        db.delete(log)
        db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------ predictions & calendar
def _d(x: date | None) -> str | None:
    return x.isoformat() if x else None


@router.get("/predictions")
def predictions(user: User = Depends(data_owner), db: Session = Depends(get_db)):
    pred, _, _ = prediction_for(db, user)
    st = pred.stats
    return {
        "today": _d(pred.today),
        "cycle_day": pred.cycle_day,
        "phase": pred.phase,
        "period_ongoing": pred.period_ongoing,
        "last_period_start": _d(pred.last_period_start),
        "next_period_start": _d(pred.next_period_start),
        "next_period_range": [_d(x) for x in pred.next_period_range] if pred.next_period_range else None,
        "days_until_period": pred.days_until_period,
        "late_days": pred.late_days,
        "ovulation_date": _d(pred.ovulation_date),
        "ovulation_source": pred.ovulation_source,
        "ovulation_confirmed": pred.ovulation_confirmed,
        "fertile_start": _d(pred.fertile_start),
        "fertile_end": _d(pred.fertile_end),
        "peak_start": _d(pred.peak_start),
        "peak_end": _d(pred.peak_end),
        "fertility_today": pred.fertility_today,
        "fertile_mucus_recent": pred.fertile_mucus_recent,
        "pregnant": pred.pregnant,
        "hormonal": pred.hormonal,
        "calendar_rule_applied": pred.calendar_rule_applied,
        "luteal_used": pred.luteal_used,
        "luteal_source": pred.luteal_source,
        "stats": asdict(st),
    }


@router.get("/calendar")
def calendar(
    start: date = Query(alias="from"),
    end: date = Query(alias="to"),
    user: User = Depends(data_owner),
    db: Session = Depends(get_db),
):
    _check_range(start, end)
    pred, periods, _ = prediction_for(db, user)
    markers = day_markers(spans(periods), pred, start, end, user.settings.period_length)
    logged = db.scalars(
        select(DayLog.date).where(DayLog.user_id == user.id, DayLog.date >= start, DayLog.date <= end)
    )
    for d in logged:
        markers.setdefault(d, set()).add("logged")
    return {"days": {d.isoformat(): sorted(tags) for d, tags in sorted(markers.items())}}


@router.get("/stats")
def stats(user: User = Depends(data_owner), db: Session = Depends(get_db)):
    pred, periods, signals = prediction_for(db, user)
    cycles = build_cycles(spans(periods), signals)
    logs = list(db.scalars(select(DayLog).where(DayLog.user_id == user.id)))
    sym = Counter(s for log in logs for s in (log.symptoms or []))
    moods = Counter(m for log in logs for m in (log.moods or []))
    since = pred.last_period_start or (pred.today - timedelta(days=35))
    current = [log for log in logs if log.date >= since and log.date <= pred.today]
    return {
        "cycles": [
            {
                "start": c.start.isoformat(),
                "length": c.length,
                "period_length": c.period_length,
                "excluded": c.excluded,
                "ovulation": _d(c.ovulation),
                "luteal": c.luteal,
            }
            for c in reversed(cycles)
        ],
        "symptoms": sym.most_common(),
        "moods": moods.most_common(),
        "temperatures": [
            {"date": log.date.isoformat(), "value": log.temperature, "disturbed": bool(log.temp_disturbed)}
            for log in sorted(current, key=lambda x: x.date)
            if log.temperature is not None
        ],
        "coverline": pred.shift.coverline if pred.shift else None,
        "cycle_start": _d(pred.last_period_start),
        "ovulation_date": _d(pred.ovulation_date) if pred.ovulation_source != "calendar" else None,
        "ovulation_confirmed": pred.ovulation_confirmed,
        "logged_days": len(logs),
    }


@router.get("/insights")
def insights(user: User = Depends(data_owner), db: Session = Depends(get_db)):
    pred, periods, signals = prediction_for(db, user)
    cycles = build_cycles(spans(periods), signals)
    rows = db.execute(
        select(DayLog.date, DayLog.symptoms, DayLog.moods).where(DayLog.user_id == user.id)
    ).all()
    logs = [(d, list(s or []), list(m or [])) for d, s, m in rows]
    return {
        "health": [asdict(f) for f in health_findings(pred.stats, cycles, pred)],
        "patterns": [asdict(p) for p in symptom_patterns(cycles, logs, pred)],
    }

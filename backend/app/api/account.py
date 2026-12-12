"""Profile, settings, data export / import and account deletion."""

from __future__ import annotations

import csv
import io
import json
from datetime import UTC, date, datetime
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..config import Settings, get_settings
from ..db import get_db
from ..models import AuthSession, DayLog, Period, User
from ..schemas import DayLogIn, MeOut, PeriodIn, SettingsIn, SettingsOut

router = APIRouter(prefix="/api", tags=["account"])

EXPORT_VERSION = 1
LOG_FIELDS = list(DayLogIn.model_fields)


def _me(user: User, settings: Settings) -> MeOut:
    return MeOut(
        id=user.id,
        email=user.email,
        name=user.name,
        settings=SettingsOut.model_validate(user.settings),
        email_available=settings.smtp_enabled and bool(user.email),
    )


@router.get("/me", response_model=MeOut)
def me(user: User = Depends(current_user), settings: Settings = Depends(get_settings)):
    return _me(user, settings)


@router.put("/settings", response_model=MeOut)
def update_settings(
    data: SettingsIn,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    for k, v in data.model_dump(exclude_none=True).items():
        setattr(user.settings, k, v)
    db.commit()
    return _me(user, settings)


@router.get("/export")
def export(
    fmt: str = Query("json", alias="format", pattern="^(json|csv)$"),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    periods = list(db.scalars(select(Period).where(Period.user_id == user.id).order_by(Period.start_date)))
    logs = list(db.scalars(select(DayLog).where(DayLog.user_id == user.id).order_by(DayLog.date)))
    stamp = datetime.now(UTC).strftime("%Y%m%d")
    if fmt == "csv":
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(["date", *LOG_FIELDS])
        for log in logs:
            row = [log.date.isoformat()]
            for f in LOG_FIELDS:
                v = getattr(log, f)
                row.append(";".join(v) if isinstance(v, list) else ("" if v is None else _csv_safe(str(v))))
            w.writerow(row)
        return Response(
            buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="selene-logs-{stamp}.csv"'},
        )
    data = {
        "app": "selene",
        "version": EXPORT_VERSION,
        "exported_at": datetime.now(UTC).isoformat(),
        "settings": SettingsOut.model_validate(user.settings).model_dump(),
        "periods": [
            {
                "start_date": p.start_date.isoformat(),
                "end_date": p.end_date.isoformat() if p.end_date else None,
            }
            for p in periods
        ],
        "logs": [{"date": log.date.isoformat(), **{f: getattr(log, f) for f in LOG_FIELDS}} for log in logs],
    }
    return Response(
        content=json.dumps(data, ensure_ascii=False, indent=1),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="selene-export-{stamp}.json"'},
    )


def _csv_safe(v: str) -> str:
    # neutralise spreadsheet formula injection
    return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


@router.post("/import")
def import_data(
    payload: dict[str, Any] = Body(...),
    replace: bool = Query(False),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if payload.get("app") != "selene" or payload.get("version") != EXPORT_VERSION:
        raise HTTPException(422, "not a Selene export file")
    raw_periods, raw_logs = payload.get("periods") or [], payload.get("logs") or []
    if not isinstance(raw_periods, list) or not isinstance(raw_logs, list):
        raise HTTPException(422, "invalid file")
    if len(raw_periods) > 2000 or len(raw_logs) > 40000:
        raise HTTPException(413, "too many records")
    try:
        periods = [PeriodIn.model_validate(p) for p in raw_periods]
        logs: list[tuple[date, DayLogIn]] = []
        for item in raw_logs:
            if not isinstance(item, dict):
                raise HTTPException(422, "invalid log entry")
            item = dict(item)
            d = date.fromisoformat(str(item.pop("date")))
            logs.append((d, DayLogIn.model_validate(item)))
    except (ValidationError, ValueError, KeyError) as e:
        raise HTTPException(422, f"invalid file: {str(e)[:200]}") from None

    if replace:
        db.execute(delete(Period).where(Period.user_id == user.id))
        db.execute(delete(DayLog).where(DayLog.user_id == user.id))
        db.flush()
    existing_starts = set(db.scalars(select(Period.start_date).where(Period.user_id == user.id)))
    added_p = 0
    for p in sorted(periods, key=lambda x: x.start_date):
        if p.start_date not in existing_starts:
            db.add(Period(user_id=user.id, start_date=p.start_date, end_date=p.end_date))
            existing_starts.add(p.start_date)
            added_p += 1
    existing_logs = {log.date: log for log in db.scalars(select(DayLog).where(DayLog.user_id == user.id))}
    for d, data in logs:
        log = existing_logs.get(d)
        if log is None:
            log = DayLog(user_id=user.id, date=d)
            db.add(log)
            existing_logs[d] = log
        for k, v in data.model_dump().items():
            setattr(log, k, v)
    db.commit()
    return {"periods_added": added_p, "logs_imported": len(logs)}


@router.delete("/account", status_code=204)
def delete_account(
    request: Request,
    confirm: str = Query(...),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if confirm != "DELETE":
        raise HTTPException(422, "confirmation required")
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    db.delete(user)
    db.commit()
    resp = Response(status_code=204)
    resp.delete_cookie(settings.session_cookie, path="/", secure=settings.secure_cookies, httponly=True)
    resp.headers["Clear-Site-Data"] = '"cookies", "storage", "cache"'
    return resp

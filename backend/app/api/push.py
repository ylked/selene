from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..config import Settings, get_settings
from ..db import get_db
from ..models import PushSubscription, User
from ..notify import message, send_email, send_push, vapid_keys
from ..schemas import PushEndpointIn, PushSubscriptionIn

router = APIRouter(prefix="/api/push", tags=["push"])

MAX_DEVICES = 20


@router.get("/vapid-key")
def vapid_key(
    _: User = Depends(current_user), db: Session = Depends(get_db), settings: Settings = Depends(get_settings)
):
    return {"public_key": vapid_keys(db, settings)[1]}


@router.get("/subscriptions")
def subscriptions(user: User = Depends(current_user), db: Session = Depends(get_db)):
    subs = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id))
    return [{"id": s.id, "user_agent": s.user_agent, "created_at": s.created_at.isoformat()} for s in subs]


@router.post("/subscribe", status_code=204)
def subscribe(
    data: PushSubscriptionIn,
    user_agent: str | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    existing = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint))
    if existing is not None:
        # an endpoint belongs to one browser profile: re-bind it to the current user
        existing.user_id = user.id
        existing.p256dh, existing.auth = data.keys["p256dh"], data.keys["auth"]
    else:
        count = len(list(db.scalars(select(PushSubscription.id).where(PushSubscription.user_id == user.id))))
        if count >= MAX_DEVICES:
            raise HTTPException(409, "too many devices")
        db.add(
            PushSubscription(
                user_id=user.id,
                endpoint=data.endpoint,
                p256dh=data.keys["p256dh"],
                auth=data.keys["auth"],
                user_agent=(user_agent or "")[:255] or None,
            )
        )
    db.commit()
    return Response(status_code=204)


@router.post("/unsubscribe", status_code=204)
def unsubscribe(data: PushEndpointIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.execute(
        delete(PushSubscription).where(
            PushSubscription.user_id == user.id, PushSubscription.endpoint == data.endpoint
        )
    )
    db.commit()
    return Response(status_code=204)


@router.post("/test")
def test(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    title, body = message(user.settings.locale, "test")
    sent = send_push(db, settings, user, title, body, "/settings", "test")
    emailed = False
    if user.settings.email_notifications and user.email:
        emailed = send_email(settings, user.email, title, body)
    return {"push_sent": sent, "email_sent": emailed}

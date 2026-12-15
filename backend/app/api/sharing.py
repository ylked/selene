"""Sharing: an owner invites someone (by a one-time link) to see their whole tracking, read-only."""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..auth import current_user, hash_token
from ..db import get_db
from ..models import Share, User
from ..schemas import ShareAcceptIn, SharedSettings, SharePatchIn

router = APIRouter(prefix="/api/shares", tags=["sharing"])

INVITE_DAYS = 7
MAX_PENDING = 5
MAX_SHARES = 10


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def _display(u: User) -> str:
    return u.name or (u.email.split("@")[0] if u.email else "?")


def _received(s: Share) -> dict:
    o = s.owner
    return {
        "id": s.id,
        "owner_id": o.id,
        "name": _display(o),
        "notify": s.notify,
        "since": s.accepted_at.isoformat() if s.accepted_at else None,
        "settings": SharedSettings.model_validate(o.settings).model_dump(),
    }


def _pending_invite(db: Session, token: str) -> Share:
    s = db.scalar(select(Share).where(Share.token_hash == hash_token(token), Share.viewer_id.is_(None)))
    # one 404 for unknown, used and expired: nothing to learn by guessing
    if s is None or _aware(s.expires_at) < datetime.now(UTC):
        raise HTTPException(404, "invite not found or expired")
    return s


def data_owner(
    of: str | None = Query(None, max_length=36),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> User:
    """Whose data a read endpoint returns: yours, or someone who shared theirs with you (`?of=<id>`)."""
    if of is None or of == user.id:
        return user
    share = db.scalar(select(Share).where(Share.owner_id == of, Share.viewer_id == user.id))
    if share is None:
        raise HTTPException(404, "not found")
    return share.owner


@router.get("")
def list_shares(user: User = Depends(current_user), db: Session = Depends(get_db)):
    now = datetime.now(UTC)
    given, received = [], []
    for s in db.scalars(select(Share).where(Share.owner_id == user.id).order_by(Share.created_at)):
        if s.viewer_id is None:
            if _aware(s.expires_at) < now:
                continue
            given.append({"id": s.id, "pending": True, "expires_at": s.expires_at.isoformat()})
        else:
            v = s.viewer
            given.append(
                {
                    "id": s.id,
                    "pending": False,
                    "name": _display(v),  # type: ignore[arg-type]
                    "email": v.email if v else None,
                    "since": s.accepted_at.isoformat() if s.accepted_at else None,
                }
            )
    for s in db.scalars(select(Share).where(Share.viewer_id == user.id).order_by(Share.accepted_at)):
        received.append(_received(s))
    return {"given": given, "received": received}


@router.post("", status_code=201)
def create_invite(user: User = Depends(current_user), db: Session = Depends(get_db)):
    now = datetime.now(UTC)
    expired = (Share.owner_id == user.id, Share.viewer_id.is_(None), Share.expires_at < now)
    db.execute(delete(Share).where(*expired))
    mine = list(db.scalars(select(Share).where(Share.owner_id == user.id)))
    if sum(s.viewer_id is None for s in mine) >= MAX_PENDING or len(mine) >= MAX_SHARES:
        raise HTTPException(429, "too many invites")
    token = secrets.token_urlsafe(32)
    s = Share(owner_id=user.id, token_hash=hash_token(token), expires_at=now + timedelta(days=INVITE_DAYS))
    db.add(s)
    db.commit()
    # the raw token is only ever returned here; the database keeps its hash
    return {"id": s.id, "token": token, "expires_at": s.expires_at.isoformat()}


@router.get("/invite")
def preview_invite(
    token: str = Query(min_length=20, max_length=128),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    s = _pending_invite(db, token)
    return {"name": _display(s.owner), "own": s.owner_id == user.id}


@router.post("/accept")
def accept_invite(data: ShareAcceptIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = _pending_invite(db, data.token)
    if s.owner_id == user.id:
        raise HTTPException(422, "this is your own invite")
    existing = db.scalar(select(Share).where(Share.owner_id == s.owner_id, Share.viewer_id == user.id))
    if existing is not None:  # already shared: burn the duplicate invite
        db.delete(s)
        db.commit()
        return _received(existing)
    s.viewer_id, s.token_hash, s.accepted_at = user.id, None, datetime.now(UTC)
    db.commit()
    db.refresh(s)
    return _received(s)


def _involved(db: Session, user: User, share_id: str) -> Share:
    s = db.get(Share, share_id)
    if s is None or user.id not in (s.owner_id, s.viewer_id):
        raise HTTPException(404, "share not found")
    return s


@router.patch("/{share_id}")
def update_share(
    share_id: str, data: SharePatchIn, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    s = _involved(db, user, share_id)
    if s.viewer_id != user.id:  # only the viewer decides about their own reminders
        raise HTTPException(404, "share not found")
    s.notify = data.notify
    db.commit()
    return _received(s)


@router.delete("/{share_id}", status_code=204)
def delete_share(share_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The owner revokes (or cancels an invite); the viewer stops following."""
    db.delete(_involved(db, user, share_id))
    db.commit()
    return Response(status_code=204)

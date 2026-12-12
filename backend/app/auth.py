"""Authentication: OpenID Connect (authentik) login, opaque server-side sessions."""

from __future__ import annotations

import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .config import Settings, get_settings
from .db import get_db
from .models import AuthSession, User, UserSettings

log = logging.getLogger("selene.auth")
router = APIRouter(prefix="/api/auth", tags=["auth"])

LOCAL_SUB = "local-user"
_oauth: OAuth | None = None


def get_oauth(settings: Settings) -> OAuth:
    global _oauth
    if _oauth is None:
        _oauth = OAuth()
        _oauth.register(
            "authentik",
            client_id=settings.oidc_client_id,
            client_secret=settings.oidc_client_secret,
            server_metadata_url=settings.oidc_issuer.rstrip("/") + "/.well-known/openid-configuration",
            client_kwargs={"scope": settings.oidc_scopes, "code_challenge_method": "S256"},
        )
    return _oauth


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def safe_next(target: str | None) -> str:
    """Only allow local absolute paths: prevents open redirects (//evil, /\\evil, https://...)."""
    if not target or not target.startswith("/") or target.startswith("//") or "\\" in target:
        return "/"
    if any(c in target for c in "\r\n\t") or target.startswith("/api/"):
        return "/"
    return target[:512]


def upsert_user(db: Session, sub: str, email: str | None, name: str | None, locale: str) -> User:
    user = db.scalar(select(User).where(User.sub == sub))
    if user is None:
        user = User(sub=sub, email=email, name=name)
        user.settings = UserSettings(locale=locale if locale in ("fr", "en") else "fr")
        db.add(user)
        try:
            db.flush()
        except IntegrityError:  # a concurrent first request created the same user: use that one
            db.rollback()
            user = db.scalars(select(User).where(User.sub == sub)).one()
    else:
        user.email, user.name = email or user.email, name or user.name
    user.last_login = datetime.now(UTC)
    db.flush()
    return user


def create_session(db: Session, user: User, settings: Settings, user_agent: str | None) -> str:
    token = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    db.add(
        AuthSession(
            id=hash_token(token),
            user_id=user.id,
            created_at=now,
            last_seen=now,
            expires_at=now + timedelta(days=settings.session_days),
            user_agent=(user_agent or "")[:255],
        )
    )
    # opportunistic cleanup of expired sessions
    db.execute(delete(AuthSession).where(AuthSession.expires_at < now))
    db.commit()
    return token


def set_session_cookie(resp: Response, token: str, settings: Settings) -> None:
    resp.set_cookie(
        settings.session_cookie,
        token,
        max_age=settings.session_days * 86400,
        path="/",
        secure=settings.secure_cookies,
        httponly=True,
        samesite="lax",
    )


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def current_user(
    request: Request, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)
) -> User:
    if settings.auth_mode == "disabled":
        user = upsert_user(db, LOCAL_SUB, None, "Local user", settings.default_locale)
        db.commit()
        return user
    token = request.cookies.get(settings.session_cookie)
    if not token or len(token) > 128:
        raise HTTPException(401, "not authenticated")
    sess = db.get(AuthSession, hash_token(token))
    now = datetime.now(UTC)
    if sess is None or _aware(sess.expires_at) < now:
        raise HTTPException(401, "not authenticated")
    # sliding expiration, written at most hourly
    if now - _aware(sess.last_seen) > timedelta(hours=1):
        sess.last_seen = now
        sess.expires_at = now + timedelta(days=settings.session_days)
        db.commit()
    user = db.get(User, sess.user_id)
    if user is None:
        raise HTTPException(401, "not authenticated")
    request.state.session_id = sess.id
    return user


@router.get("/login")
async def login(request: Request, next: str | None = None, settings: Settings = Depends(get_settings)):
    if settings.auth_mode == "disabled":
        return RedirectResponse(safe_next(next), status_code=303)
    request.session.clear()
    request.session["next"] = safe_next(next)
    client = get_oauth(settings).authentik
    return await client.authorize_redirect(request, settings.app_base_url + "/api/auth/callback")


@router.get("/callback")
async def callback(
    request: Request, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)
):
    if settings.auth_mode == "disabled":
        return RedirectResponse("/", status_code=303)
    client = get_oauth(settings).authentik
    try:
        token = await client.authorize_access_token(request)
    except OAuthError as e:
        log.warning("OIDC callback failed: %s", e.error)
        request.session.clear()
        return RedirectResponse("/login?error=oidc", status_code=303)
    info = token.get("userinfo") or {}
    sub = info.get("sub")
    if not sub:
        return RedirectResponse("/login?error=oidc", status_code=303)

    email = (info.get("email") or "").lower() or None
    if settings.allowed_emails and (not email or email not in settings.allowed_emails):
        return RedirectResponse("/login?error=forbidden", status_code=303)
    if settings.allowed_groups:
        groups = set(info.get("groups") or [])
        if not groups & settings.allowed_groups:
            return RedirectResponse("/login?error=forbidden", status_code=303)

    name = info.get("name") or info.get("preferred_username")
    user = upsert_user(db, str(sub), email, name, settings.default_locale)
    nxt = safe_next(request.session.get("next"))
    request.session.clear()
    session_token = create_session(db, user, settings, request.headers.get("user-agent"))
    resp = RedirectResponse(nxt, status_code=303)
    set_session_cookie(resp, session_token, settings)
    return resp


@router.post("/logout", status_code=204)
def logout(
    request: Request, db: Session = Depends(get_db), settings: Settings = Depends(get_settings)
) -> Response:
    token = request.cookies.get(settings.session_cookie)
    if token and len(token) <= 128:
        db.execute(delete(AuthSession).where(AuthSession.id == hash_token(token)))
        db.commit()
    resp = Response(status_code=204)
    resp.delete_cookie(settings.session_cookie, path="/", secure=settings.secure_cookies, httponly=True)
    resp.headers["Clear-Site-Data"] = '"cookies", "storage", "cache"'
    return resp

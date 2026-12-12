"""Security tests: authentication, authorisation (IDOR), CSRF / Fetch Metadata, headers,
cookies, open redirects, injection and input limits."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.auth import hash_token, safe_next
from app.config import get_settings
from app.models import AuthSession

from .conftest import ORIGIN, make_client
from .test_api import _today

PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/callback", "/api/auth/logout"}


def _concrete(path: str) -> str:
    return (
        path.replace("{period_id}", "00000000-0000-0000-0000-000000000000")
        .replace("{day}", "2026-01-01")
        .replace("{rest:path}", "x")
    )


# ------------------------------------------------------------------ authentication
def test_every_api_route_requires_authentication(app, anon):
    checked = 0
    for path, ops in app.openapi()["paths"].items():
        if not path.startswith("/api/") or path in PUBLIC:
            continue
        for method in ops:
            method = method.upper()
            r = anon.request(method, _concrete(path), json={} if method in ("POST", "PUT") else None)
            assert r.status_code == 401, f"{method} {path} -> {r.status_code}"
            checked += 1
    assert checked >= 18


@pytest.mark.parametrize("token", ["", "garbage", "x" * 500, "' OR 1=1 --"])
def test_invalid_session_tokens_rejected(app, token):
    c = make_client(app)
    c.cookies.set(get_settings().session_cookie, token, domain="selene.test")
    assert c.get("/api/me").status_code == 401


def test_expired_session_rejected(client, db):
    sess = db.scalar(select(AuthSession))
    sess.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.get("/api/me").status_code == 401


def test_session_token_is_stored_hashed(client, db):
    token = client.cookies.get(get_settings().session_cookie)
    ids = list(db.scalars(select(AuthSession.id)))
    assert token not in ids
    assert hash_token(token) in ids


def test_login_redirects_to_idp_with_pkce_state_and_nonce(anon, monkeypatch):
    from app import auth

    meta = {
        "issuer": "https://auth.test/application/o/selene/",
        "authorization_endpoint": "https://auth.test/application/o/authorize/",
        "token_endpoint": "https://auth.test/application/o/token/",
        "jwks_uri": "https://auth.test/application/o/selene/jwks/",
    }
    client = auth.get_oauth(get_settings()).authentik

    async def fake_load(*a, **k):
        client.server_metadata.update(meta)
        return meta

    monkeypatch.setattr(client, "load_server_metadata", fake_load)
    r = anon.get("/api/auth/login", params={"next": "//evil.example/steal"})
    assert r.status_code in (302, 303, 307)
    loc = r.headers["location"]
    assert loc.startswith("https://auth.test/application/o/authorize/")
    for part in (
        "code_challenge=",
        "code_challenge_method=S256",
        "state=",
        "nonce=",
        "redirect_uri=https%3A%2F%2Fselene.test%2Fapi%2Fauth%2Fcallback",
    ):
        assert part in loc
    cookie = r.headers["set-cookie"]
    assert cookie.startswith("__Host-selene_oauth=")
    assert "secure" in cookie.lower() and "httponly" in cookie.lower() and "samesite=lax" in cookie.lower()


def test_callback_without_state_is_rejected(anon):
    r = anon.get("/api/auth/callback", params={"code": "abc", "state": "forged"})
    assert r.status_code == 303
    assert r.headers["location"] == "/login?error=oidc"
    assert "selene_session" not in r.headers.get("set-cookie", "")


@pytest.mark.parametrize(
    "target,expected",
    [
        (None, "/"),
        ("/calendar", "/calendar"),
        ("//evil.example", "/"),
        ("/\\evil.example", "/"),
        ("https://evil.example", "/"),
        ("javascript:alert(1)", "/"),
        ("/ok\r\nSet-Cookie: x=1", "/"),
        ("/api/auth/logout", "/"),
    ],
)
def test_safe_next_prevents_open_redirect(target, expected):
    assert safe_next(target) == expected


# ------------------------------------------------------------------ authorisation (IDOR)
def test_users_cannot_access_each_others_data(client, other):
    t = _today()
    pid = client.post("/api/periods", json={"start_date": str(t - timedelta(days=5))}).json()["id"]
    client.put(f"/api/logs/{t}", json={"notes": "private", "flow": "light"})

    assert other.get("/api/periods").json() == []
    assert other.get(f"/api/logs/{t}").json() is None
    assert other.get("/api/logs", params={"from": str(t - timedelta(days=5)), "to": str(t)}).json() == []
    assert other.put(f"/api/periods/{pid}", json={"start_date": str(t)}).status_code == 404
    assert other.delete(f"/api/periods/{pid}").status_code == 404
    assert other.get("/api/export").json()["logs"] == []
    other.delete(f"/api/logs/{t}")
    assert client.get(f"/api/logs/{t}").json()["notes"] == "private"
    assert len(client.get("/api/periods").json()) == 1


def test_push_unsubscribe_cannot_remove_other_users_device(client, other, db):
    from app.models import PushSubscription

    sub = {"endpoint": "https://push.example/abc", "keys": {"p256dh": "k", "auth": "a"}}
    assert client.post("/api/push/subscribe", json=sub).status_code == 204
    other.post("/api/push/unsubscribe", json={"endpoint": sub["endpoint"]})
    assert db.scalar(select(PushSubscription)) is not None


def test_push_subscription_validation(client):
    assert (
        client.post(
            "/api/push/subscribe", json={"endpoint": "http://insecure", "keys": {"p256dh": "k", "auth": "a"}}
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/push/subscribe", json={"endpoint": "https://x", "keys": {"p256dh": "k"}}
        ).status_code
        == 422
    )


# ------------------------------------------------------------------ CSRF & Fetch Metadata
def test_cross_origin_post_rejected(client):
    t = _today()
    r = client.put(f"/api/logs/{t}", json={"flow": "light"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    assert client.get(f"/api/logs/{t}").json() is None


def test_cross_site_fetch_metadata_rejected(client):
    r = client.get("/api/me", headers={"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "cors"})
    assert r.status_code == 403
    r = client.post("/api/auth/logout", headers={"Sec-Fetch-Site": "cross-site", "Origin": "null"})
    assert r.status_code == 403


def test_cross_site_top_level_navigation_allowed_for_oidc_callback(anon):
    r = anon.get(
        "/api/auth/callback",
        headers={"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"},
    )
    assert r.status_code == 303


def test_same_origin_post_without_origin_needs_same_origin_metadata(client):
    t = _today()
    c = client
    c.headers.pop("Origin")
    r = c.put(f"/api/logs/{t}", json={"flow": "light"}, headers={"Sec-Fetch-Site": "same-site"})
    assert r.status_code == 403
    r = c.put(f"/api/logs/{t}", json={"flow": "light"}, headers={"Sec-Fetch-Site": "same-origin"})
    assert r.status_code == 200
    c.headers["Origin"] = ORIGIN


def test_form_encoded_bodies_rejected(client):
    t = _today()
    r = client.put(
        f"/api/logs/{t}", content="flow=light", headers={"Content-Type": "application/x-www-form-urlencoded"}
    )
    assert r.status_code == 415
    r = client.put(f"/api/logs/{t}", content="flow=light", headers={"Content-Type": "text/plain"})
    assert r.status_code == 415


def test_oversized_body_rejected(client):
    t = _today()
    r = client.put(
        f"/api/logs/{t}", content=b"{" + b" " * 1_100_000 + b"}", headers={"Content-Type": "application/json"}
    )
    assert r.status_code == 413


# ------------------------------------------------------------------ headers & cookies
def test_security_headers_present(client):
    for path in ("/api/me", "/", "/calendar"):
        r = client.get(path)
        h = r.headers
        csp = h["content-security-policy"]
        for d in (
            "default-src 'self'",
            "script-src 'self'",
            "object-src 'none'",
            "base-uri 'none'",
            "frame-ancestors 'none'",
            "require-trusted-types-for 'script'",
        ):
            assert d in csp
        assert "unsafe-inline" not in csp and "unsafe-eval" not in csp
        assert h["x-content-type-options"] == "nosniff"
        assert h["x-frame-options"] == "DENY"
        assert h["referrer-policy"] == "strict-origin-when-cross-origin"
        assert h["strict-transport-security"].startswith("max-age=")
        assert h["cross-origin-opener-policy"] == "same-origin-allow-popups"
        assert h["cross-origin-resource-policy"] == "same-origin"
        assert "camera=()" in h["permissions-policy"]
        assert "server" not in {k.lower() for k in h if k.lower() == "x-powered-by"}


def test_api_responses_not_cached(client):
    assert client.get("/api/me").headers["cache-control"] == "no-store"


def test_session_cookie_flags(app):
    from fastapi import Response

    from app.auth import set_session_cookie

    resp = Response()
    set_session_cookie(resp, "tok", get_settings())
    cookie = resp.headers["set-cookie"]
    assert cookie.startswith("__Host-selene_session=tok")
    low = cookie.lower()
    assert "httponly" in low and "secure" in low and "samesite=lax" in low and "path=/" in low
    assert "domain=" not in low


# ------------------------------------------------------------------ injection & traversal
@pytest.mark.parametrize("payload", ["' OR '1'='1", "1; DROP TABLE users;--", "..%2f..%2fetc%2fpasswd"])
def test_sql_injection_in_path_params(client, payload):
    r = client.get(f"/api/logs/{payload}")
    assert r.status_code in (404, 422)
    r = client.delete(f"/api/periods/{payload}")
    assert r.status_code in (404, 422)
    assert client.get("/api/me").status_code == 200


@pytest.mark.parametrize(
    "path", ["/..%2f..%2fetc/passwd", "/assets/..%2f..%2f..%2fetc%2fpasswd", "/%2e%2e/%2e%2e/etc/passwd"]
)
def test_static_path_traversal(anon, path):
    r = anon.get(path)
    assert "root:" not in r.text


def test_rate_limit_on_auth_endpoints(app):
    c = make_client(app)
    codes = [c.post("/api/auth/logout").status_code for _ in range(35)]
    assert 429 in codes


def test_openapi_has_no_secrets(anon):
    text = anon.get("/api/openapi.json").text
    s = get_settings()
    assert s.secret_key not in text and s.oidc_client_secret not in text

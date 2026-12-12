"""HTTP hardening: security headers, Fetch Metadata resource isolation, CSRF origin checks,
request size limits and a small in-memory rate limiter."""

from __future__ import annotations

import time
from collections import defaultdict, deque

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .config import Settings

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
MAX_BODY = 1_000_000
MAX_IMPORT_BODY = 10_000_000

CSP = "; ".join(
    [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "require-trusted-types-for 'script'",
    ]
)


def security_headers(settings: Settings, path: str) -> list[tuple[bytes, bytes]]:
    h = {
        "content-security-policy": CSP,
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), "
        "interest-cohort=()",
        "cross-origin-opener-policy": "same-origin-allow-popups",
        "cross-origin-resource-policy": "same-origin",
        "vary": "Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest",
    }
    if settings.secure_cookies:
        h["strict-transport-security"] = "max-age=31536000; includeSubDomains"
    if path.startswith("/api/"):
        # health data must never be stored by shared caches or the HTTP cache
        h["cache-control"] = "no-store"
    return [(k.encode(), v.encode()) for k, v in h.items()]


class RateLimiter:
    def __init__(self, limit: int, window: float) -> None:
        self.limit, self.window = limit, window
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        q = self.hits[key]
        while q and now - q[0] > self.window:
            q.popleft()
        if len(q) >= self.limit:
            return False
        q.append(now)
        if len(self.hits) > 10_000:  # bound memory
            self.hits.clear()
        return True


async def _reject(send: Send, status: int, detail: str, settings: Settings, path: str) -> None:
    body = ('{"detail":"' + detail + '"}').encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": headers + security_headers(settings, path),
        }
    )
    await send({"type": "http.response.body", "body": body})


class SecurityMiddleware:
    """Pure ASGI middleware (no BaseHTTPMiddleware, so streaming and background tasks work)."""

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.settings = settings
        self.auth_limiter = RateLimiter(limit=30, window=60)
        self.api_limiter = RateLimiter(limit=600, window=60)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path: str = scope["path"]
        method: str = scope["method"]
        headers = {k.decode().lower(): v.decode(errors="replace") for k, v in scope["headers"]}
        client = (scope.get("client") or ("?", 0))[0]

        # --- rate limiting
        if path.startswith("/api/auth/") and not self.auth_limiter.allow(client):
            await _reject(send, 429, "too many requests", self.settings, path)
            return
        if path.startswith("/api/") and not self.api_limiter.allow(client):
            await _reject(send, 429, "too many requests", self.settings, path)
            return

        if path.startswith("/api/"):
            # --- Fetch Metadata resource isolation (checked before authentication)
            site = headers.get("sec-fetch-site")
            if site and site not in ("same-origin", "same-site", "none"):
                nav_get = headers.get("sec-fetch-mode") == "navigate" and method == "GET"
                if not (nav_get and headers.get("sec-fetch-dest") not in ("object", "embed")):
                    await _reject(send, 403, "cross-site request blocked", self.settings, path)
                    return

            if method in UNSAFE_METHODS:
                # --- CSRF: browsers always send Origin on cross-origin unsafe requests
                origin = headers.get("origin")
                if origin is not None and origin != self.settings.origin:
                    await _reject(send, 403, "origin not allowed", self.settings, path)
                    return
                if origin is None and site not in (None, "same-origin"):
                    await _reject(send, 403, "origin required", self.settings, path)
                    return
                # --- only JSON bodies: blocks HTML-form based CSRF entirely
                length = int(headers.get("content-length") or 0)
                ctype = headers.get("content-type", "")
                if length > 0 and not ctype.startswith("application/json"):
                    await _reject(send, 415, "content-type must be application/json", self.settings, path)
                    return
                limit = MAX_IMPORT_BODY if path == "/api/import" else MAX_BODY
                if length > limit:
                    await _reject(send, 413, "request too large", self.settings, path)
                    return
                if headers.get("transfer-encoding", "").lower() == "chunked":
                    receive = _limited_receive(receive, limit)

        extra = security_headers(self.settings, path)

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                existing = {k.lower() for k, _ in message.get("headers", [])}
                message.setdefault("headers", [])
                message["headers"] = list(message["headers"]) + [h for h in extra if h[0] not in existing]
            await send(message)

        await self.app(scope, receive, send_wrapper)


def _limited_receive(receive: Receive, limit: int) -> Receive:
    total = 0

    async def wrapped() -> Message:
        nonlocal total
        msg = await receive()
        if msg["type"] == "http.request":
            total += len(msg.get("body", b""))
            if total > limit:
                raise ValueError("request body too large")
        return msg

    return wrapped

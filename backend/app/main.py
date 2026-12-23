from __future__ import annotations

import logging
import mimetypes
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import text
from starlette.middleware.sessions import SessionMiddleware

from .api import account, push, sharing, tracking
from .auth import router as auth_router
from .config import Settings, get_settings
from .db import get_engine
from .security import SecurityMiddleware
from .worker import worker_status

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("image/svg+xml", ".svg")

log = logging.getLogger("selene")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    if settings.auth_mode == "disabled":
        log.warning("AUTH_MODE=disabled: anyone reaching this server is logged in. Local testing only!")

    app = FastAPI(
        title="Selene API",
        version="0.1.0",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )

    # Only holds the OIDC state / nonce / PKCE verifier during login (10 minutes).
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.secret_key,
        session_cookie=settings.oauth_cookie,
        max_age=600,
        same_site="lax",
        https_only=settings.secure_cookies,
        path="/",
    )
    app.add_middleware(SecurityMiddleware, settings=settings)

    app.include_router(auth_router)
    app.include_router(account.router)
    app.include_router(tracking.router)
    app.include_router(push.router)
    app.include_router(sharing.router)

    def database_ok() -> bool:
        try:
            with get_engine().connect() as c:
                c.execute(text("SELECT 1"))
            return True
        except Exception:  # noqa: BLE001
            log.exception("health check: database unreachable")
            return False

    # Liveness for Docker's HEALTHCHECK: the app and its database. Must not depend on the worker,
    # which itself waits for the app to be healthy.
    @app.get("/api/health", include_in_schema=False)
    def health():
        if not database_ok():
            return JSONResponse({"status": "error"}, status_code=503)
        return {"status": "ok"}

    # For external monitors (Uptime Kuma...): 200 only when the app, the database and the
    # reminder worker all work; 503 otherwise, with which part failed.
    @app.get("/api/health/full", include_in_schema=False)
    def health_full():
        checks = {"database": "ok" if database_ok() else "error", "worker": "error"}
        if checks["database"] == "ok":
            checks["worker"] = worker_status(settings)
        ok = all(v == "ok" for v in checks.values())
        return JSONResponse(
            {"status": "ok" if ok else "error", "checks": checks}, status_code=200 if ok else 503
        )

    @app.api_route(
        "/api/{rest:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"], include_in_schema=False
    )
    def api_404(rest: str):
        raise HTTPException(404, "not found")

    static = Path(settings.static_dir).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str, request: Request):
        if not static.is_dir():
            return JSONResponse({"detail": "frontend not built"}, status_code=404)
        target = (static / path).resolve()
        # path traversal guard: must stay inside the static directory
        if path and target.is_relative_to(static) and target.is_file():
            if target.parent.name == "assets" and target.parent.parent == static:
                cache = "public, max-age=31536000, immutable"  # content-hashed by Vite
            else:
                cache = "no-cache"
            return FileResponse(target, headers={"Cache-Control": cache})
        if Path(path).suffix and not path.endswith(".html"):
            raise HTTPException(404, "not found")
        return FileResponse(static / "index.html", headers={"Cache-Control": "no-cache"})

    return app

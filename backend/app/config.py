from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    app_base_url: str = "http://localhost:4817"
    secret_key: str = ""
    default_locale: str = "fr"
    database_url: str = "sqlite:///./selene.db"

    auth_mode: str = "oidc"  # oidc | disabled
    oidc_issuer: str = ""
    oidc_client_id: str = ""
    oidc_client_secret: str = ""
    oidc_scopes: str = "openid email profile"
    oidc_allowed_groups: str = ""
    oidc_allowed_emails: str = ""

    session_days: int = 90

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_security: str = "starttls"

    vapid_private_key: str = ""
    vapid_public_key: str = ""

    static_dir: str = "/app/static"
    worker_interval_seconds: int = 60

    @field_validator("app_base_url")
    @classmethod
    def _strip_slash(cls, v: str) -> str:
        return v.rstrip("/")

    @property
    def origin(self) -> str:
        parts = urlsplit(self.app_base_url)
        return f"{parts.scheme}://{parts.netloc}"

    @property
    def secure_cookies(self) -> bool:
        return self.app_base_url.startswith("https://")

    @property
    def session_cookie(self) -> str:
        # __Host- prefix: Secure, Path=/, no Domain -> cannot be set by sibling subdomains
        return "__Host-selene_session" if self.secure_cookies else "selene_session"

    @property
    def oauth_cookie(self) -> str:
        return "__Host-selene_oauth" if self.secure_cookies else "selene_oauth"

    @property
    def allowed_groups(self) -> set[str]:
        return {g.strip() for g in self.oidc_allowed_groups.split(",") if g.strip()}

    @property
    def allowed_emails(self) -> set[str]:
        return {e.strip().lower() for e in self.oidc_allowed_emails.split(",") if e.strip()}

    @property
    def smtp_enabled(self) -> bool:
        return bool(self.smtp_host)


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    if not s.secret_key or len(s.secret_key) < 32:
        raise RuntimeError("SECRET_KEY must be set (at least 32 characters)")
    if s.auth_mode not in ("oidc", "disabled"):
        raise RuntimeError("AUTH_MODE must be 'oidc' or 'disabled'")
    if s.auth_mode == "oidc" and not (s.oidc_issuer and s.oidc_client_id and s.oidc_client_secret):
        raise RuntimeError("OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET are required")
    return s

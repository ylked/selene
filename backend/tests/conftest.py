import os
import tempfile

_tmp = tempfile.mkdtemp(prefix="selene-test-")
os.environ.update(
    {
        "APP_BASE_URL": "https://selene.test",
        "SECRET_KEY": "test-secret-key-0123456789-abcdefghijklmnop",
        "AUTH_MODE": "oidc",
        "OIDC_ISSUER": "https://auth.test/application/o/selene/",
        "OIDC_CLIENT_ID": "client",
        "OIDC_CLIENT_SECRET": "secret",
        "STATIC_DIR": os.path.join(_tmp, "static"),
        "DATABASE_URL": os.environ.get("TEST_DATABASE_URL", f"sqlite:///{_tmp}/test.db"),
        "SMTP_HOST": "",
    }
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import delete  # noqa: E402

from app.auth import create_session, upsert_user  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.db import Base, get_engine, get_sessionmaker  # noqa: E402
from app.main import create_app  # noqa: E402

ORIGIN = "https://selene.test"


@pytest.fixture(scope="session", autouse=True)
def _schema():
    os.makedirs(os.environ["STATIC_DIR"] + "/assets", exist_ok=True)
    with open(os.environ["STATIC_DIR"] + "/index.html", "w") as f:
        f.write("<!doctype html><title>Selene</title>")
    with open(os.environ["STATIC_DIR"] + "/assets/app-abc123.js", "w") as f:
        f.write("console.log(1)")
    Base.metadata.drop_all(get_engine())
    Base.metadata.create_all(get_engine())
    yield


@pytest.fixture(autouse=True)
def _clean():
    yield
    with get_sessionmaker()() as db:
        for table in reversed(Base.metadata.sorted_tables):
            db.execute(delete(table))
        db.commit()


@pytest.fixture
def db():
    with get_sessionmaker()() as s:
        yield s


@pytest.fixture
def app():
    return create_app(get_settings())


def make_client(app) -> TestClient:
    return TestClient(app, base_url=ORIGIN, headers={"Origin": ORIGIN}, follow_redirects=False)


@pytest.fixture
def anon(app):
    return make_client(app)


def login_as(app, sub: str, email: str | None = None) -> TestClient:
    settings = get_settings()
    with get_sessionmaker()() as db:
        user = upsert_user(db, sub, email or f"{sub}@example.test", sub, "en")
        db.commit()
        token = create_session(db, user, settings, "pytest")
    c = make_client(app)
    c.cookies.set(settings.session_cookie, token, domain="selene.test")
    return c


@pytest.fixture
def client(app):
    return login_as(app, "alice")


@pytest.fixture
def other(app):
    return login_as(app, "mallory")

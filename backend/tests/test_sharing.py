from datetime import UTC, date, datetime, timedelta

import pytest

from app.auth import hash_token
from app.models import NotificationLog, Share, User
from app.notify import message, partner_reminders
from app.predictions import PeriodSpan, predict

from .conftest import login_as
from .test_reminders import TZ, settings


def _today() -> date:
    return datetime.now(UTC).date()


def _invite(c) -> str:
    r = c.post("/api/shares")
    assert r.status_code == 201
    return r.json()["token"]


def _seed(c):
    t = _today()
    c.put("/api/settings", json={"timezone": "UTC"})
    c.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=40)), "end_date": str(t - timedelta(days=36))},
    )
    c.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=12)), "end_date": str(t - timedelta(days=8))},
    )
    c.put(f"/api/logs/{t}", json={"symptoms": ["cramps"], "notes": "hello"})


@pytest.fixture
def partner(app):
    return login_as(app, "bob")


def test_invite_accept_and_read_only_access(client, partner, other, db):
    _seed(client)
    owner_id = client.get("/api/me").json()["id"]
    token = _invite(client)
    # the token itself is never stored
    assert db.query(Share).filter(Share.token_hash == token).count() == 0
    assert db.query(Share).filter(Share.token_hash == hash_token(token)).count() == 1

    assert partner.get("/api/shares/invite", params={"token": token}).json() == {
        "name": "alice",
        "own": False,
    }
    r = partner.post("/api/shares/accept", json={"token": token})
    assert r.status_code == 200
    got = r.json()
    assert got["owner_id"] == owner_id and got["name"] == "alice" and got["settings"]["period_length"] == 5
    assert "notify_time" not in got["settings"]

    # the partner reads everything with ?of=
    of = {"of": owner_id}
    t = _today()
    assert len(partner.get("/api/periods", params=of).json()) == 2
    assert partner.get(f"/api/logs/{t}", params=of).json()["notes"] == "hello"
    assert partner.get("/api/predictions", params=of).json() == client.get("/api/predictions").json()
    for path in ("/api/stats", "/api/insights"):
        assert partner.get(path, params=of).status_code == 200
    cal = {"of": owner_id, "from": str(t - timedelta(days=14)), "to": str(t)}
    assert partner.get("/api/calendar", params=cal).json() == client.get("/api/calendar", params=cal).json()
    # ...but their own data stays their own
    assert partner.get("/api/periods").json() == []

    # read-only: writes never take ?of= and always hit the caller's own data
    partner.put(f"/api/logs/{t}", params=of, json={"notes": "bob was here"})
    assert client.get(f"/api/logs/{t}").json()["notes"] == "hello"
    pid = client.get("/api/periods").json()[0]["id"]
    assert partner.delete(f"/api/periods/{pid}").status_code == 404
    assert partner.put(f"/api/periods/{pid}", json={"start_date": str(t)}).status_code == 404

    # someone without a share sees nothing, with the same answer as for an unknown id
    assert other.get("/api/periods", params=of).status_code == 404
    assert (
        other.get("/api/predictions", params={"of": "00000000-0000-0000-0000-000000000000"}).status_code
        == 404
    )

    # both sides see the share
    given = client.get("/api/shares").json()["given"]
    assert [g["name"] for g in given] == ["bob"] and not given[0]["pending"]
    assert [r["name"] for r in partner.get("/api/shares").json()["received"]] == ["alice"]


def test_invite_is_single_use_and_expires(client, partner, other, db):
    token = _invite(client)
    assert partner.post("/api/shares/accept", json={"token": token}).status_code == 200
    assert other.post("/api/shares/accept", json={"token": token}).status_code == 404
    assert other.get("/api/shares/invite", params={"token": token}).status_code == 404

    token2 = _invite(client)
    s = db.query(Share).filter(Share.token_hash == hash_token(token2)).one()
    s.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert other.post("/api/shares/accept", json={"token": token2}).status_code == 404
    assert other.post("/api/shares/accept", json={"token": "x" * 43}).status_code == 404


def test_cannot_accept_own_invite_and_duplicates_collapse(client, partner):
    token = _invite(client)
    assert client.get("/api/shares/invite", params={"token": token}).json()["own"] is True
    assert client.post("/api/shares/accept", json={"token": token}).status_code == 422
    partner.post("/api/shares/accept", json={"token": token})
    partner.post("/api/shares/accept", json={"token": _invite(client)})
    assert len(partner.get("/api/shares").json()["received"]) == 1
    assert len(client.get("/api/shares").json()["given"]) == 1


def test_pending_invite_limit(client):
    for _ in range(5):
        _invite(client)
    assert client.post("/api/shares").status_code == 429


def test_revoke_and_leave(client, partner, other):
    owner_id = client.get("/api/me").json()["id"]
    partner.post("/api/shares/accept", json={"token": _invite(client)})
    share_id = client.get("/api/shares").json()["given"][0]["id"]
    # a third person can neither see nor remove it
    assert other.delete(f"/api/shares/{share_id}").status_code == 404
    assert other.patch(f"/api/shares/{share_id}", json={"notify": False}).status_code == 404
    # only the viewer changes their reminders
    assert client.patch(f"/api/shares/{share_id}", json={"notify": False}).status_code == 404
    assert partner.patch(f"/api/shares/{share_id}", json={"notify": False}).json()["notify"] is False
    # the owner revokes: access ends immediately
    assert client.delete(f"/api/shares/{share_id}").status_code == 204
    assert partner.get("/api/predictions", params={"of": owner_id}).status_code == 404
    # the viewer can also stop following
    partner.post("/api/shares/accept", json={"token": _invite(client)})
    share_id = partner.get("/api/shares").json()["received"][0]["id"]
    assert partner.delete(f"/api/shares/{share_id}").status_code == 204
    assert client.get("/api/shares").json()["given"] == []


def test_deleting_an_account_removes_its_shares(client, partner, db):
    partner.post("/api/shares/accept", json={"token": _invite(client)})
    assert client.delete("/api/account", params={"confirm": "DELETE"}).status_code == 204
    assert db.query(Share).count() == 0
    assert partner.get("/api/shares").json() == {"given": [], "received": []}


def test_partner_only_account(partner):
    assert partner.get("/api/me").json()["settings"]["tracks_cycle"] is True
    r = partner.put("/api/settings", json={"tracks_cycle": False, "onboarded": True})
    assert r.json()["settings"]["tracks_cycle"] is False


def test_partner_reminders():
    periods = [
        PeriodSpan(date(2026, 1, 1), date(2026, 1, 5)),
        PeriodSpan(date(2026, 1, 29), date(2026, 2, 2)),
    ]
    s = settings(period_upcoming_days=2)
    at = lambda d, h=10: datetime(d.year, d.month, d.day, h, 0, tzinfo=TZ)  # noqa: E731
    d = date(2026, 2, 24)  # next period 02-26
    dues = partner_reminders(s, predict(periods, d), d, at(d), "sid", "Alice")
    assert [x.kind for x in dues] == ["partner_upcoming:sid"] and dues[0].n == 2
    assert message("en", dues[0].msg, dues[0].n, name="Alice") == (
        "Alice's period soon",
        "Alice's period is expected in 2 day(s).",
    )
    assert message("fr", dues[0].msg, 2, discreet=True, name="Alice") == ("Selene", "Vous avez un rappel.")
    assert message("fr", "partner_today", name="Alice")[0] == "Règles d’Alice"
    assert message("fr", "partner_today", name="Marie")[0] == "Règles de Marie"
    assert partner_reminders(s, predict(periods, d), d, at(d, 8), "sid", "Alice") == []  # before notify_time
    d = date(2026, 2, 26)
    assert [x.msg for x in partner_reminders(s, predict(periods, d), d, at(d), "sid", "A")] == [
        "partner_today"
    ]
    # started: the day of and after the logged start
    started = [*periods, PeriodSpan(date(2026, 2, 25), None)]
    d = date(2026, 2, 26)
    dues = partner_reminders(s, predict(started, d), d, at(d), "sid", "A")
    assert [x.msg for x in dues] == ["partner_started"] and dues[0].ref_date == date(2026, 2, 25)
    d = date(2026, 2, 28)
    assert partner_reminders(s, predict(started, d), d, at(d), "sid", "A") == []
    assert partner_reminders(s, predict(periods, d, hormonal=True), d, at(d), "sid", "A") == []


def test_worker_sends_partner_reminders_once(app, client, partner, db, monkeypatch):
    from app import notify, worker

    pushed = []
    monkeypatch.setattr(
        notify, "send_push", lambda db, st, user, title, body, url, tag: pushed.append((user.sub, title)) or 1
    )
    t = _today()
    client.put("/api/settings", json={"timezone": "UTC", "cycle_length": 28})
    client.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=54)), "end_date": str(t - timedelta(days=50))},
    )
    client.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=26)), "end_date": str(t - timedelta(days=22))},
    )
    partner.put("/api/settings", json={"timezone": "UTC", "notify_time": "00:00", "tracks_cycle": False})
    client.put("/api/settings", json={"notify_time": "23:59", "notify_period_upcoming": False})
    partner.post("/api/shares/accept", json={"token": _invite(client)})
    now = datetime.combine(t, datetime.min.time(), tzinfo=UTC) + timedelta(hours=12)
    assert worker.run_once(db, now) >= 1
    assert ("bob", "alice's period soon") in pushed
    assert worker.run_once(db, now) == 0  # once only
    assert (
        db.query(NotificationLog)
        .filter(NotificationLog.user_id == db.query(User.id).filter(User.sub == "bob").scalar())
        .count()
        == 1
    )

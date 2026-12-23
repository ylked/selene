from datetime import date, timedelta
from types import SimpleNamespace

from app.service import user_today


def _today() -> date:
    # default user timezone
    return user_today(SimpleNamespace(timezone="Europe/Zurich"))


def test_health(anon):
    r = anon.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_full_health_reports_worker(anon, db):
    from datetime import UTC, datetime

    from app.worker import beat

    r = anon.get("/api/health/full")  # worker never ran
    assert r.status_code == 503
    assert r.json() == {"status": "error", "checks": {"database": "ok", "worker": "error"}}

    beat(db, datetime.now(UTC) - timedelta(minutes=10))  # stale heartbeat
    assert anon.get("/api/health/full").status_code == 503

    beat(db)
    r = anon.get("/api/health/full")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "checks": {"database": "ok", "worker": "ok"}}
    assert r.headers["cache-control"].startswith("no-store")


def test_me_and_defaults(client):
    r = client.get("/api/me")
    assert r.status_code == 200
    body = r.json()
    assert body["email"] == "alice@example.test"
    assert body["settings"]["cycle_length"] == 28
    assert body["settings"]["onboarded"] is False
    assert body["email_available"] is False


def test_update_settings(client):
    r = client.put("/api/settings", json={"cycle_length": 31, "timezone": "Europe/Paris", "locale": "fr"})
    assert r.status_code == 200
    s = r.json()["settings"]
    assert (s["cycle_length"], s["timezone"], s["locale"]) == (31, "Europe/Paris", "fr")


def test_settings_validation(client):
    assert client.put("/api/settings", json={"cycle_length": 5}).status_code == 422
    assert client.put("/api/settings", json={"timezone": "Mars/Olympus"}).status_code == 422
    assert client.put("/api/settings", json={"pill_time": "25:00"}).status_code == 422
    assert client.put("/api/settings", json={"unknown_field": 1}).status_code == 422


def test_period_crud_and_predictions(client):
    t = _today()
    first = client.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=40)), "end_date": str(t - timedelta(days=36))},
    )
    assert first.status_code == 201
    r = client.post("/api/periods", json={"start_date": str(t - timedelta(days=10))})
    assert r.status_code == 201
    pid = r.json()["id"]

    periods = client.get("/api/periods").json()
    assert [p["start_date"] for p in periods] == [str(t - timedelta(days=10)), str(t - timedelta(days=40))]

    pred = client.get("/api/predictions").json()
    assert pred["cycle_day"] == 11
    assert pred["stats"]["cycle_length"] == 30
    assert pred["next_period_start"] == str(t + timedelta(days=20))

    r = client.put(
        f"/api/periods/{pid}",
        json={"start_date": str(t - timedelta(days=10)), "end_date": str(t - timedelta(days=6))},
    )
    assert r.status_code == 200 and r.json()["end_date"] == str(t - timedelta(days=6))
    assert client.delete(f"/api/periods/{pid}").status_code == 204
    assert len(client.get("/api/periods").json()) == 1


def test_period_overlap_and_validation(client):
    t = _today()
    client.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=10)), "end_date": str(t - timedelta(days=6))},
    )
    r = client.post("/api/periods", json={"start_date": str(t - timedelta(days=8))})
    assert r.status_code == 409
    r = client.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=3)), "end_date": str(t - timedelta(days=5))},
    )
    assert r.status_code == 422
    r = client.post("/api/periods", json={"start_date": str(t + timedelta(days=30))})
    assert r.status_code == 422


def test_new_period_closes_open_one(client):
    t = _today()
    client.post("/api/periods", json={"start_date": str(t - timedelta(days=30))})
    client.post("/api/periods", json={"start_date": str(t - timedelta(days=2))})
    old = [p for p in client.get("/api/periods").json() if p["start_date"] == str(t - timedelta(days=30))][0]
    assert old["end_date"] == str(t - timedelta(days=26))  # default period length 5


def test_day_log_roundtrip(client):
    t = _today()
    payload = {
        "flow": "medium",
        "symptoms": ["cramps", "headache", "cramps"],
        "moods": ["calm"],
        "temperature": 36.55,
        "mucus": "egg_white",
        "notes": "<script>alert(1)</script>",
    }
    r = client.put(f"/api/logs/{t}", json=payload)
    assert r.status_code == 200
    got = client.get(f"/api/logs/{t}").json()
    assert got["symptoms"] == ["cramps", "headache"]
    assert got["notes"] == "<script>alert(1)</script>"  # stored as data, rendered as text by the UI
    lst = client.get("/api/logs", params={"from": str(t - timedelta(days=3)), "to": str(t)}).json()
    assert len(lst) == 1
    assert client.delete(f"/api/logs/{t}").status_code == 204
    assert client.get(f"/api/logs/{t}").json() is None


def test_day_log_validation(client):
    t = _today()
    assert client.put(f"/api/logs/{t}", json={"flow": "torrential"}).status_code == 422
    assert client.put(f"/api/logs/{t}", json={"symptoms": ["telepathy"]}).status_code == 422
    assert client.put(f"/api/logs/{t}", json={"temperature": 50}).status_code == 422
    assert client.put(f"/api/logs/{t}", json={"notes": "x" * 2001}).status_code == 422
    assert client.put(f"/api/logs/{t + timedelta(days=5)}", json={}).status_code == 422
    assert client.put("/api/logs/not-a-date", json={}).status_code == 422


def test_log_range_limit(client):
    assert client.get("/api/logs", params={"from": "2020-01-01", "to": "2026-01-01"}).status_code == 422
    assert client.get("/api/logs", params={"from": "2026-02-01", "to": "2026-01-01"}).status_code == 422


def test_calendar_and_stats(client):
    t = _today()
    for back in (60, 32, 4):
        client.post(
            "/api/periods",
            json={"start_date": str(t - timedelta(days=back)), "end_date": str(t - timedelta(days=back - 4))},
        )
    client.put(f"/api/logs/{t}", json={"symptoms": ["bloating"], "temperature": 36.6})
    cal = client.get(
        "/api/calendar", params={"from": str(t - timedelta(days=5)), "to": str(t + timedelta(days=40))}
    ).json()
    assert "period" in cal["days"][str(t - timedelta(days=4))]
    assert "logged" in cal["days"][str(t)]
    assert any("period_predicted" in tags for tags in cal["days"].values())
    st = client.get("/api/stats").json()
    assert [c["length"] for c in st["cycles"]] == [None, 28, 28]
    assert st["symptoms"] == [["bloating", 1]]
    assert st["temperatures"][0]["value"] == 36.6


def test_export_import_roundtrip(client, app):
    from .conftest import login_as

    t = _today()
    client.post(
        "/api/periods",
        json={"start_date": str(t - timedelta(days=20)), "end_date": str(t - timedelta(days=16))},
    )
    client.put(f"/api/logs/{t}", json={"flow": "spotting", "symptoms": ["acne"], "notes": "=cmd|calc"})
    exported = client.get("/api/export").json()
    assert exported["app"] == "selene" and len(exported["logs"]) == 1

    csv = client.get("/api/export", params={"format": "csv"}).text
    assert "'=cmd|calc" in csv  # formula injection neutralised

    bob = login_as(app, "bob")
    r = bob.post("/api/import", json=exported)
    assert r.status_code == 200, r.text
    assert r.json() == {"periods_added": 1, "logs_imported": 1}
    assert bob.get(f"/api/logs/{t}").json()["symptoms"] == ["acne"]
    # importing twice does not duplicate periods
    assert bob.post("/api/import", json=exported).json()["periods_added"] == 0


def test_import_rejects_garbage(client):
    assert client.post("/api/import", json={"app": "other"}).status_code == 422
    bad = {"app": "selene", "version": 1, "periods": [], "logs": [{"date": "2026-01-01", "flow": "lava"}]}
    assert client.post("/api/import", json=bad).status_code == 422


def test_delete_account(client):
    t = _today()
    client.put(f"/api/logs/{t}", json={"flow": "light"})
    assert client.delete("/api/account").status_code == 422
    r = client.delete("/api/account", params={"confirm": "DELETE"})
    assert r.status_code == 204
    assert "Clear-Site-Data" in r.headers
    assert client.get("/api/me").status_code == 401


def test_logout(client):
    r = client.post("/api/auth/logout")
    assert r.status_code == 204
    assert r.headers["Clear-Site-Data"] == '"cookies", "storage", "cache"'
    assert client.get("/api/me").status_code == 401


def test_spa_fallback_and_static(anon):
    r = anon.get("/calendar")
    assert r.status_code == 200 and "Selene" in r.text
    assert r.headers["cache-control"] == "no-cache"
    r = anon.get("/assets/app-abc123.js")
    assert r.status_code == 200 and "immutable" in r.headers["cache-control"]
    assert anon.get("/assets/missing.js").status_code == 404
    assert anon.get("/api/nope").status_code == 404


def test_logging_bleeding_creates_and_extends_periods(client):
    t = _today()
    past = t - timedelta(days=30)
    client.put(f"/api/logs/{past}", json={"flow": "medium"})
    periods = client.get("/api/periods").json()
    assert periods == [{"id": periods[0]["id"], "start_date": str(past), "end_date": str(past)}]

    client.put(f"/api/logs/{past + timedelta(days=1)}", json={"flow": "light"})
    client.put(f"/api/logs/{past - timedelta(days=1)}", json={"flow": "heavy"})
    p = client.get("/api/periods").json()[0]
    assert (p["start_date"], p["end_date"]) == (str(past - timedelta(days=1)), str(past + timedelta(days=1)))

    client.put(f"/api/logs/{past + timedelta(days=4)}", json={"flow": "spotting"})  # spotting: no change
    assert len(client.get("/api/periods").json()) == 1

    client.put(f"/api/logs/{t}", json={"flow": "medium"})
    periods = client.get("/api/periods").json()
    assert len(periods) == 2
    assert periods[0] == {"id": periods[0]["id"], "start_date": str(t), "end_date": None}
    assert client.get("/api/predictions").json()["period_ongoing"] is True

    client.put(f"/api/logs/{t}", json={"flow": "heavy", "symptoms": ["cramps"]})  # idempotent
    assert len(client.get("/api/periods").json()) == 2


def test_insights_and_new_fields(client):
    today = _today()
    # 4 regular cycles with cramps on day 1-2
    for k in range(4, 0, -1):
        start = today - timedelta(days=28 * k + 3)
        r = client.post(
            "/api/periods",
            json={"start_date": start.isoformat(), "end_date": (start + timedelta(days=4)).isoformat()},
        )
        assert r.status_code == 201, r.text
        for d in (0, 1):
            client.put(f"/api/logs/{(start + timedelta(days=d)).isoformat()}", json={"symptoms": ["cramps"]})
    r = client.get("/api/insights")
    assert r.status_code == 200
    body = r.json()
    topics = {f["topic"]: f for f in body["health"]}
    assert topics["frequency"]["code"] == "normal" and topics["regularity"]["code"] == "regular"
    cramps = next(p for p in body["patterns"] if p["key"] == "cramps")
    assert cramps["anchor"] == "period" and cramps["cycles_with"] == cramps["cycles_tracked"]

    # temperature flagged as disturbed round-trips and is exported
    day = today.isoformat()
    r = client.put(f"/api/logs/{day}", json={"temperature": 36.6, "temp_disturbed": True})
    assert r.status_code == 200 and r.json()["temp_disturbed"] is True
    assert client.get("/api/export").json()["logs"][-1]["temp_disturbed"] is True

    # hormonal contraception hides fertility estimates
    assert client.get("/api/predictions").json()["fertile_start"] is not None
    assert client.put("/api/settings", json={"hormonal_contraception": True}).json()["settings"][
        "hormonal_contraception"
    ]
    p = client.get("/api/predictions").json()
    assert p["hormonal"] and p["fertile_start"] is None and p["fertility_today"] == "unknown"
    days = client.get(
        f"/api/calendar?from={today.isoformat()}&to={(today + timedelta(days=60)).isoformat()}"
    ).json()["days"]
    assert not any({"fertile", "ovulation"} & set(tags) for tags in days.values())


def test_positive_pregnancy_test_pauses_predictions(client):
    today = _today()
    start = today - timedelta(days=40)
    client.post(
        "/api/periods",
        json={"start_date": start.isoformat(), "end_date": (start + timedelta(days=4)).isoformat()},
    )
    assert client.get("/api/predictions").json()["late_days"] > 0
    client.put(f"/api/logs/{today.isoformat()}", json={"pregnancy_test": "positive"})
    p = client.get("/api/predictions").json()
    assert (
        p["pregnant"] and p["phase"] == "pregnancy" and p["late_days"] == 0 and p["next_period_start"] is None
    )


def test_period_end_can_be_undone(client):
    today = _today()
    start = (today - timedelta(days=2)).isoformat()
    pid = client.post("/api/periods", json={"start_date": start}).json()["id"]
    assert (
        client.put(
            f"/api/periods/{pid}", json={"start_date": start, "end_date": today.isoformat()}
        ).status_code
        == 200
    )
    assert client.get("/api/predictions").json()["period_ongoing"] is True  # ends today: still a period day
    r = client.put(f"/api/periods/{pid}", json={"start_date": start, "end_date": None})
    assert r.status_code == 200 and r.json()["end_date"] is None
    assert client.get("/api/predictions").json()["period_ongoing"] is True


def test_upsert_user_survives_concurrent_creation(app):
    from app.auth import upsert_user
    from app.db import get_sessionmaker
    from app.models import User

    sm = get_sessionmaker()
    with sm() as a, sm() as b:
        upsert_user(a, "race-sub", None, "A", "fr")
        a.commit()
        # b looked the user up before a's insert was visible: its first lookup finds nothing
        real = b.scalar
        calls = []
        b.scalar = lambda *args, **kw: calls.append(1) or (None if len(calls) == 1 else real(*args, **kw))
        u = upsert_user(b, "race-sub", None, "B", "fr")
        b.commit()
        assert u.sub == "race-sub"
        assert b.query(User).filter_by(sub="race-sub").count() == 1


def test_replace_all_periods_from_calendar(client, other):
    t = _today()
    d = lambda n: str(t - timedelta(days=n))  # noqa: E731
    client.post("/api/periods", json={"start_date": d(60), "end_date": d(56)})
    client.post("/api/periods", json={"start_date": d(30), "end_date": d(26)})
    client.post("/api/periods", json={"start_date": d(2), "end_date": None})
    keep_id = next(p["id"] for p in client.get("/api/periods").json() if p["start_date"] == d(60))
    other.post("/api/periods", json={"start_date": d(10), "end_date": d(8)})
    # move one start, shorten one, delete nothing else, add an old one
    body = {
        "periods": [
            {"start_date": d(90), "end_date": d(86)},
            {"start_date": d(60), "end_date": d(58)},
            {"start_date": d(31), "end_date": d(26)},
            {"start_date": d(2), "end_date": None},
        ]
    }
    r = client.put("/api/periods", json=body)
    assert r.status_code == 200, r.text
    got = [(p["start_date"], p["end_date"]) for p in r.json()]
    assert got == [(d(2), None), (d(31), d(26)), (d(60), d(58)), (d(90), d(86))]
    assert any(p["id"] == keep_id for p in r.json())
    assert len(other.get("/api/periods").json()) == 1  # someone else's data untouched
    # invalid lists change nothing
    bad = {"periods": [{"start_date": d(10), "end_date": d(5)}, {"start_date": d(7), "end_date": None}]}
    assert client.put("/api/periods", json=bad).status_code == 409
    assert (
        client.put("/api/periods", json={"periods": [{"start_date": str(t + timedelta(days=5))}]}).status_code
        == 422
    )
    assert (
        client.put("/api/periods", json={"periods": [{"start_date": d(40), "end_date": d(10)}]}).status_code
        == 422
    )
    assert len(client.get("/api/periods").json()) == 4
    # an empty list clears the history
    assert client.put("/api/periods", json={"periods": []}).json() == []

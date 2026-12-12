from datetime import date, timedelta

from app.insights import health_findings, symptom_patterns
from app.predictions import PeriodSpan, build_cycles, compute_stats, predict

D = timedelta


def from_lengths(start: date, lengths: list[int], plen: int = 5) -> list[PeriodSpan]:
    starts = [start]
    for n in lengths:
        starts.append(starts[-1] + D(n))
    return [PeriodSpan(s, s + D(plen - 1)) for s in starts]


def findings(periods, today):
    cycles = build_cycles(periods)
    st = compute_stats(cycles)
    return {f.topic: f for f in health_findings(st, cycles, predict(periods, today))}


def test_figo_normal_cycles():
    periods = from_lengths(date(2026, 1, 1), [28, 30, 27, 29])
    f = findings(periods, periods[-1].start + D(3))
    assert f["frequency"].code == "normal"
    assert f["regularity"].code == "regular" and f["regularity"].value == 3
    assert f["duration"].code == "normal"
    assert "absent" not in f


def test_figo_needs_three_cycles():
    periods = from_lengths(date(2026, 1, 1), [28, 30])
    f = findings(periods, periods[-1].start + D(3))
    assert "frequency" not in f and "regularity" not in f


def test_figo_frequent_and_infrequent():
    p = from_lengths(date(2026, 1, 1), [22, 21, 22])
    assert findings(p, p[-1].start + D(1))["frequency"].code == "frequent"
    p = from_lengths(date(2026, 1, 1), [40, 42, 41])
    assert findings(p, p[-1].start + D(1))["frequency"].code == "infrequent"


def test_figo_regularity_thresholds():
    p = from_lengths(date(2026, 1, 1), [25, 33, 28])  # variation 8: depends on age
    assert findings(p, p[-1].start + D(1))["regularity"].code == "borderline"
    p = from_lengths(date(2026, 1, 1), [24, 36, 28])  # variation 12
    assert findings(p, p[-1].start + D(1))["regularity"].code == "irregular"


def test_figo_prolonged_bleeding():
    p = from_lengths(date(2026, 1, 1), [28], plen=10)
    assert findings(p, p[-1].start + D(15))["duration"].code == "prolonged"


def test_absent_period_after_90_days():
    p = [PeriodSpan(date(2026, 1, 1), date(2026, 1, 5))]
    assert findings(p, date(2026, 4, 5))["absent"].value == 94
    assert "absent" not in findings(p, date(2026, 3, 1))


def test_patterns_from_own_logs():
    periods = from_lengths(date(2026, 1, 1), [28, 28, 28, 28])  # 4 complete cycles, current from 2026-04-23
    logs = []
    for k in range(4):
        s = date(2026, 1, 1) + D(28 * k)
        logs.append((s, ["cramps"], []))
        logs.append((s + D(1), ["cramps"], ["sensitive"]))
        if k < 3:
            logs.append((s + D(26), ["headache"], []))  # 2 days before the next period
        logs.append((s + D(12), [], ["energetic"] if k == 0 else []))
    today = date(2026, 4, 23) + D(25)  # 3 days before the next expected period
    pred = predict(periods, today)
    pats = {p.key: p for p in symptom_patterns(build_cycles(periods), logs, pred)}

    cramps = pats["cramps"]
    assert (cramps.anchor, cramps.lo, cramps.hi) == ("period", 1, 2)
    assert (cramps.cycles_with, cramps.cycles_tracked) == (4, 4)
    head = pats["headache"]
    assert (head.anchor, head.lo, head.hi, head.cycles_with) == ("premenstrual", 2, 2, 3)
    assert head.upcoming is True and cramps.upcoming is False
    assert "energetic" not in pats  # only 1 of 4 cycles
    assert pats["sensitive"].kind == "mood"


def test_no_patterns_with_little_data():
    periods = from_lengths(date(2026, 1, 1), [28, 28])
    logs = [(date(2026, 1, 1), ["cramps"], []), (date(2026, 1, 29), ["cramps"], [])]
    assert symptom_patterns(build_cycles(periods), logs, predict(periods, date(2026, 3, 1))) == []

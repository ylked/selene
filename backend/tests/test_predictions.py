from datetime import date, timedelta

from app.predictions import (
    PeriodSpan,
    build_cycles,
    compute_stats,
    day_markers,
    detect_thermal_shift,
    predict,
)


def regular(start: date, n: int, length: int = 28, plen: int = 5) -> list[PeriodSpan]:
    return [
        PeriodSpan(start + timedelta(days=i * length), start + timedelta(days=i * length + plen - 1))
        for i in range(n)
    ]


def test_no_data_returns_empty_prediction():
    p = predict([], date(2026, 1, 10))
    assert p.phase == "none"
    assert p.next_period_start is None
    assert p.stats.cycle_length == 28


def test_build_cycles_lengths():
    cycles = build_cycles(regular(date(2026, 1, 1), 3, 30))
    assert [c.length for c in cycles] == [30, 30, None]
    assert all(c.period_length == 5 for c in cycles)


def test_stats_average_last_six_and_outliers_ignored():
    starts = [date(2026, 1, 1)]
    for length in [27, 29, 120, 28, 30, 26, 28, 29]:
        starts.append(starts[-1] + timedelta(days=length))
    periods = [PeriodSpan(s, s + timedelta(days=4)) for s in starts]
    st = compute_stats(build_cycles(periods))
    # 120 is excluded; last six plausible: 29, 28, 30, 26, 28, 29
    assert st.cycle_length == round((29 + 28 + 30 + 26 + 28 + 29) / 6, 1)
    assert st.cycles_used == 6
    assert st.cycle_max == 30


def test_irregular_flag():
    starts = [date(2026, 1, 1)]
    for length in [22, 35, 24, 38]:
        starts.append(starts[-1] + timedelta(days=length))
    st = compute_stats(build_cycles([PeriodSpan(s, None) for s in starts]))
    assert st.irregular is True


def test_next_period_and_fertile_window_regular_cycle():
    periods = regular(date(2026, 1, 1), 3, 28)  # last start 2026-02-26
    today = date(2026, 3, 5)
    p = predict(periods, today)
    assert p.last_period_start == date(2026, 2, 26)
    assert p.cycle_day == 8
    assert p.next_period_start == date(2026, 3, 26)
    assert p.ovulation_date == date(2026, 3, 12)  # 14 days before
    assert p.fertile_start == date(2026, 3, 7)
    assert p.fertile_end == date(2026, 3, 13)
    assert p.phase == "follicular"
    assert p.days_until_period == 21
    assert p.late_days == 0


def test_phase_period_and_fertile_and_luteal():
    periods = regular(date(2026, 1, 1), 2, 28)  # last start 2026-01-29
    assert predict(periods, date(2026, 1, 30)).phase == "period"
    assert predict(periods, date(2026, 2, 10)).phase == "fertile"
    assert predict(periods, date(2026, 2, 12)).phase == "ovulation"
    assert predict(periods, date(2026, 2, 20)).phase == "luteal"


def test_late_period():
    periods = regular(date(2026, 1, 1), 2, 28)  # next expected 2026-02-26
    p = predict(periods, date(2026, 3, 1))
    assert p.late_days == 3
    assert p.next_period_start == date(2026, 3, 1)
    assert p.days_until_period == 0


def test_open_period_is_ongoing_then_expires():
    periods = [PeriodSpan(date(2026, 1, 1), date(2026, 1, 5)), PeriodSpan(date(2026, 1, 29), None)]
    assert predict(periods, date(2026, 1, 31)).period_ongoing is True
    assert predict(periods, date(2026, 2, 15)).period_ongoing is False


def test_after_fertile_window_shows_next_cycle_window():
    periods = regular(date(2026, 1, 1), 2, 28)  # last start 2026-01-29, next 2026-02-26
    p = predict(periods, date(2026, 2, 20))
    assert p.ovulation_date == date(2026, 3, 12)
    assert p.fertile_start == date(2026, 3, 7)


def test_thermal_shift_detection():
    start = date(2026, 1, 1)
    temps = {start + timedelta(days=i): 36.4 for i in range(14)}
    for i in range(14, 20):
        temps[start + timedelta(days=i)] = 36.8
    assert detect_thermal_shift(temps, start, start + timedelta(days=25)) == start + timedelta(days=13)


def test_no_thermal_shift_on_flat_curve():
    start = date(2026, 1, 1)
    temps = {start + timedelta(days=i): 36.5 + (0.05 if i % 2 else 0) for i in range(25)}
    assert detect_thermal_shift(temps, start, start + timedelta(days=25)) is None


def test_confirmed_ovulation_overrides_calendar_estimate():
    periods = [PeriodSpan(date(2026, 1, 1), date(2026, 1, 5))]
    temps = {date(2026, 1, 1) + timedelta(days=i): 36.3 for i in range(16)}
    for i in range(16, 20):
        temps[date(2026, 1, 1) + timedelta(days=i)] = 36.75
    p = predict(periods, date(2026, 1, 20), temps=temps)
    assert p.ovulation_confirmed is True
    assert p.ovulation_date == date(2026, 1, 16)


def test_custom_defaults_used_without_history():
    p = predict([PeriodSpan(date(2026, 1, 1), None)], date(2026, 1, 3), default_cycle=32, luteal=12)
    assert p.next_period_start == date(2026, 2, 2)
    assert p.ovulation_date == date(2026, 1, 21)


def test_day_markers_cover_period_prediction_and_fertility():
    periods = regular(date(2026, 1, 1), 2, 28)
    today = date(2026, 2, 5)
    pred = predict(periods, today)
    m = day_markers(periods, pred, date(2026, 1, 1), date(2026, 3, 31))
    assert "period" in m[date(2026, 1, 1)]
    assert "period" in m[date(2026, 1, 29)]
    assert "period_predicted" in m[date(2026, 2, 26)]
    assert "fertile" in m[date(2026, 2, 10)]
    assert "ovulation" in m[date(2026, 2, 12)]
    assert all(not ({"period", "period_predicted"} <= tags) for tags in m.values())


def test_day_markers_respects_range():
    periods = regular(date(2026, 1, 1), 2, 28)
    pred = predict(periods, date(2026, 2, 5))
    m = day_markers(periods, pred, date(2026, 2, 1), date(2026, 2, 7))
    assert all(date(2026, 2, 1) <= d <= date(2026, 2, 7) for d in m)

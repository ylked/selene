"""Prediction rules. Expected dates are computed by hand from the rules documented in app/predictions.py."""

from datetime import date, timedelta

from app.predictions import (
    PeriodSpan,
    Signals,
    build_cycles,
    compute_stats,
    day_markers,
    detect_thermal_shift,
    predict,
)

D = timedelta


def regular(start: date, n: int, length: int = 28, plen: int = 5) -> list[PeriodSpan]:
    return [PeriodSpan(start + D(i * length), start + D(i * length + plen - 1)) for i in range(n)]


def from_lengths(start: date, lengths: list[int], plen: int = 5) -> list[PeriodSpan]:
    starts = [start]
    for n in lengths:
        starts.append(starts[-1] + D(n))
    return [PeriodSpan(s, s + D(plen - 1)) for s in starts]


# ------------------------------------------------------------------ statistics
def test_no_data_returns_empty_prediction():
    p = predict([], date(2026, 1, 10))
    assert p.phase == "none" and p.next_period_start is None and p.fertility_today == "unknown"
    assert p.stats.cycle_length == 28


def test_build_cycles_lengths():
    cycles = build_cycles(regular(date(2026, 1, 1), 3, 30))
    assert [c.length for c in cycles] == [30, 30, None]
    assert all(c.period_length == 5 for c in cycles)


def test_average_uses_last_six_cycles():
    st = compute_stats(build_cycles(from_lengths(date(2025, 1, 1), [35, 35, 27, 29, 28, 30, 26, 28])))
    assert st.cycle_length == round((27 + 29 + 28 + 30 + 26 + 28) / 6, 1)
    assert st.cycles_used == 6
    assert st.variation == 35 - 26  # over the last 12 included cycles


def test_probable_missed_log_is_excluded():
    # 56 days is twice the median: most likely a period that was not logged
    cycles = build_cycles(from_lengths(date(2026, 1, 1), [28, 29, 27, 56, 28]))
    assert [c.excluded for c in cycles if c.length] == [False, False, False, True, False]
    st = compute_stats(cycles)
    assert st.cycle_length == 28.0 and st.excluded == 1


def test_implausible_lengths_excluded_even_with_little_history():
    st = compute_stats(build_cycles(from_lengths(date(2026, 1, 1), [10, 28])))
    assert st.cycle_length == 28.0 and st.cycles_used == 1


def test_sample_standard_deviation_needs_three_cycles():
    assert compute_stats(build_cycles(from_lengths(date(2026, 1, 1), [27, 29]))).cycle_length_sd is None
    st = compute_stats(build_cycles(from_lengths(date(2026, 1, 1), [26, 28, 30])))
    assert st.cycle_length_sd == 2.0


# ------------------------------------------------------------------ calendar predictions
def test_regular_cycle_prediction():
    periods = regular(date(2026, 1, 1), 5)  # last start 2026-04-23, sd 0 -> spread 1
    p = predict(periods, date(2026, 4, 30))
    assert p.cycle_day == 8
    assert p.next_period_start == date(2026, 5, 21)
    assert p.next_period_range == (date(2026, 5, 20), date(2026, 5, 22))
    assert p.ovulation_date == date(2026, 5, 7) and p.ovulation_source == "calendar"
    # Wilcox window (ov-5 .. ov) + day after, widened by 1 day of uncertainty each side
    assert (p.fertile_start, p.fertile_end) == (date(2026, 5, 1), date(2026, 5, 9))
    assert (p.peak_start, p.peak_end) == (date(2026, 5, 5), date(2026, 5, 7))
    assert p.phase == "follicular" and p.fertility_today == "low"


def test_little_history_widens_window():
    periods = regular(date(2026, 1, 1), 3)  # 2 cycles: spread 2
    p = predict(periods, date(2026, 3, 5))
    assert p.ovulation_date == date(2026, 3, 12)
    assert (p.fertile_start, p.fertile_end) == (date(2026, 3, 5), date(2026, 3, 15))
    assert p.next_period_range == (date(2026, 3, 24), date(2026, 3, 28))
    assert p.fertility_today == "high"


def test_phases_and_fertility_levels():
    periods = regular(date(2026, 1, 1), 5)
    assert predict(periods, date(2026, 4, 25)).phase == "period"
    assert predict(periods, date(2026, 4, 28)).phase == "follicular"
    p = predict(periods, date(2026, 5, 2))
    assert (p.phase, p.fertility_today) == ("fertile", "high")
    p = predict(periods, date(2026, 5, 5))
    assert (p.phase, p.fertility_today) == ("fertile", "peak")
    p = predict(periods, date(2026, 5, 7))
    assert (p.phase, p.fertility_today) == ("ovulation", "peak")
    p = predict(periods, date(2026, 5, 12))
    assert (p.phase, p.fertility_today) == ("luteal", "low")


def test_after_window_shows_next_cycle_window():
    p = predict(regular(date(2026, 1, 1), 5), date(2026, 5, 12))
    assert p.ovulation_date == date(2026, 6, 4)  # next cycle: 2026-05-21 + 28 - 14


def test_late_period():
    p = predict(regular(date(2026, 1, 1), 5), date(2026, 5, 24))
    assert p.late_days == 3
    assert p.next_period_start == date(2026, 5, 24) and p.days_until_period == 0


def test_open_period_is_ongoing_then_expires():
    periods = [PeriodSpan(date(2026, 1, 1), date(2026, 1, 5)), PeriodSpan(date(2026, 1, 29), None)]
    assert predict(periods, date(2026, 1, 31)).period_ongoing is True
    assert predict(periods, date(2026, 2, 15)).period_ongoing is False


def test_custom_defaults_used_without_history():
    p = predict([PeriodSpan(date(2026, 1, 1), None)], date(2026, 1, 3), default_cycle=32, luteal=12)
    assert p.next_period_start == date(2026, 2, 2)
    assert p.ovulation_date == date(2026, 1, 21)


# ------------------------------------------------------------------ temperature (Sensiplan)
def temps_from(start: date, values: list[float]) -> dict[date, float]:
    return {start + D(i): v for i, v in enumerate(values)}


def test_thermal_shift_basic_rule():
    start = date(2026, 1, 1)
    t = temps_from(start, [36.4] * 14 + [36.7, 36.7, 36.65, 36.7])
    s = detect_thermal_shift(t, start, start + D(30))
    assert s is not None
    assert s.first_high == start + D(14) and s.ovulation == start + D(13)
    assert s.confirmed_on == start + D(16) and s.coverline == 36.4


def test_thermal_shift_exception_rule_needs_fourth_reading():
    start = date(2026, 1, 1)
    t = temps_from(start, [36.4] * 10 + [36.5, 36.5, 36.55])  # 3rd only +0.15
    assert detect_thermal_shift(t, start, start + D(30)) is None
    t[start + D(13)] = 36.45  # 4th reading above the coverline
    s = detect_thermal_shift(t, start, start + D(30))
    assert s is not None and s.confirmed_on == start + D(13) and s.ovulation == start + D(9)


def test_thermal_shift_rejected_when_a_high_reading_drops():
    start = date(2026, 1, 1)
    t = temps_from(start, [36.4] * 10 + [36.5, 36.5, 36.55, 36.4, 36.4])
    assert detect_thermal_shift(t, start, start + D(30)) is None


def test_no_thermal_shift_on_flat_curve():
    start = date(2026, 1, 1)
    t = temps_from(start, [36.5 + (0.05 if i % 2 else 0) for i in range(25)])
    assert detect_thermal_shift(t, start, start + D(25)) is None


def test_disturbed_readings_are_ignored():
    start = date(2026, 1, 1)
    vals = [36.4] * 14 + [36.7, 36.7, 36.7]
    vals[12] = 37.5  # fever
    t = temps_from(start, vals)
    assert detect_thermal_shift(t, start, start + D(20)) is None
    s = detect_thermal_shift(t, start, start + D(20), disturbed={start + D(12)})
    assert s is not None and s.ovulation == start + D(13)


def test_gaps_in_high_readings_prevent_confirmation():
    start = date(2026, 1, 1)
    t = temps_from(start, [36.4] * 10)
    t.update({start + D(10): 36.7, start + D(14): 36.7, start + D(18): 36.7})
    assert detect_thermal_shift(t, start, start + D(20)) is None


def test_confirmed_ovulation_drives_prediction():
    start = date(2026, 1, 1)
    periods = [PeriodSpan(start, start + D(4))]
    sig = Signals(temps=temps_from(start, [36.3] * 16 + [36.7] * 4))  # first high day 16
    p = predict(periods, date(2026, 1, 20), signals=sig)
    assert p.ovulation_source == "temperature" and p.ovulation_confirmed
    assert p.ovulation_date == date(2026, 1, 16)
    assert p.next_period_start == date(2026, 1, 30)  # ovulation + 14-day luteal phase
    assert p.fertility_today == "low"  # after the confirming 3rd reading (2026-01-19)
    assert p.phase == "luteal"


def test_personal_luteal_phase_from_past_cycles():
    start = date(2026, 1, 1)
    periods = regular(start, 4)  # 3 complete cycles, current from 2026-03-26
    temps: dict[date, float] = {}
    for k in range(2):  # 2 cycles with first high reading on day 18 -> ovulation day 17 -> luteal 12
        cs = start + D(28 * k)
        temps.update(temps_from(cs, [36.4] * 17 + [36.8] * 11))
    p = predict(periods, date(2026, 3, 28), signals=Signals(temps=temps))
    assert p.stats.luteal_length == 12.0 and p.stats.luteal_cycles == 2
    assert p.luteal_source == "personal" and p.luteal_used == 12
    assert p.ovulation_date == date(2026, 4, 11)  # 2026-04-23 - 12


# ------------------------------------------------------------------ other signals
def test_positive_lh_test_moves_ovulation():
    start = date(2026, 1, 1)
    sig = Signals(lh_positive={date(2026, 1, 12)})
    p = predict([PeriodSpan(start, start + D(4))], date(2026, 1, 12), signals=sig)
    assert p.ovulation_source == "lh_test" and not p.ovulation_confirmed
    assert p.ovulation_date == date(2026, 1, 13)
    assert p.next_period_start == date(2026, 1, 27)
    assert p.fertile_end == date(2026, 1, 14)
    assert p.fertility_today == "peak"


def test_fertile_mucus_raises_fertility_outside_calendar_window():
    periods = regular(date(2026, 1, 1), 5)
    today = date(2026, 4, 28)  # calendar says low
    assert predict(periods, today).fertility_today == "low"
    p = predict(periods, today, signals=Signals(fertile_mucus={today - D(1)}))
    assert p.fertility_today == "high" and p.fertile_mucus_recent


def test_hormonal_contraception_hides_fertility():
    p = predict(regular(date(2026, 1, 1), 5), date(2026, 5, 5), hormonal=True)
    assert p.phase == "hormonal" and p.fertility_today == "unknown"
    assert p.fertile_start is None and p.ovulation_date is None and p.future_fertile == []
    assert p.next_period_start == date(2026, 5, 21)


def test_positive_pregnancy_test_stops_predictions():
    periods = regular(date(2026, 1, 1), 5)
    p = predict(periods, date(2026, 5, 30), signals=Signals(pregnancy_positive={date(2026, 5, 28)}))
    assert p.phase == "pregnancy" and p.pregnant
    assert p.next_period_start is None and p.late_days == 0
    # a test from a previous cycle does not count
    p = predict(periods, date(2026, 5, 1), signals=Signals(pregnancy_positive={date(2026, 1, 20)}))
    assert not p.pregnant


def test_avoid_goal_adds_calendar_rule_with_six_cycles():
    periods = from_lengths(date(2026, 1, 1), [26, 30, 28, 27, 29, 28])
    s = periods[-1].start
    track = predict(periods, s + D(2))
    assert (track.fertile_start, track.fertile_end) == (s + D(8), s + D(16))
    avoid = predict(periods, s + D(2), goal="avoid")
    # shortest 26 - 18 = day 8, longest 30 - 11 = day 19
    assert (avoid.fertile_start, avoid.fertile_end) == (s + D(7), s + D(18))
    assert avoid.calendar_rule_applied and not track.calendar_rule_applied


def test_avoid_goal_without_enough_history_does_not_apply_rule():
    periods = from_lengths(date(2026, 1, 1), [28, 28, 28])
    assert not predict(periods, date(2026, 3, 30), goal="avoid").calendar_rule_applied


# ------------------------------------------------------------------ calendar markers
def test_day_markers_cover_period_prediction_and_fertility():
    periods = regular(date(2026, 1, 1), 5)
    pred = predict(periods, date(2026, 4, 30))
    m = day_markers(periods, pred, date(2026, 4, 1), date(2026, 6, 30))
    assert "period" in m[date(2026, 4, 23)]
    assert "period_predicted" in m[date(2026, 5, 21)]
    assert "fertile" in m[date(2026, 5, 1)] and "fertile" in m[date(2026, 5, 9)]
    assert "peak" in m[date(2026, 5, 6)] and "ovulation" in m[date(2026, 5, 7)]
    assert "fertile" not in m.get(date(2026, 5, 10), set())
    assert all(not ({"period", "period_predicted"} <= tags) for tags in m.values())


def test_day_markers_respects_range():
    periods = regular(date(2026, 1, 1), 2)
    pred = predict(periods, date(2026, 2, 5))
    m = day_markers(periods, pred, date(2026, 2, 1), date(2026, 2, 7))
    assert all(date(2026, 2, 1) <= d <= date(2026, 2, 7) for d in m)


def test_hormonal_markers_have_no_fertility():
    periods = regular(date(2026, 1, 1), 5)
    pred = predict(periods, date(2026, 4, 30), hormonal=True)
    m = day_markers(periods, pred, date(2026, 4, 1), date(2026, 6, 30))
    assert not any(tags & {"fertile", "peak", "ovulation"} for tags in m.values())
    assert any("period_predicted" in tags for tags in m.values())

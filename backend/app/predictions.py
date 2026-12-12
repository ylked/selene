"""Cycle statistics and predictions. Pure functions, no database access.

Every rule below is taken from published, widely used references; the constants name them.

- Cycle: from one period start to the day before the next one (day 1 = first day of bleeding).
- Cycle length used for predictions: mean of the last 6 cycles, ignoring implausible values and cycles
  that look like a missed or extra log (more than 1.6x or less than 0.6x the median of the last 12,
  with >= 4 cycles).
- Fertile window: the 6 days ending on ovulation day (Wilcox, Weinberg & Baird, NEJM 1995), plus the day
  after ovulation because the egg survives 12-24 h and ovulation timing is uncertain. When ovulation is only
  estimated from the calendar, the window is widened by the variability of the user's own cycles
  (Wilcox et al., BMJ 2000: the fertile window is highly variable and rarely predictable from the calendar).
- Peak fertility: the 2 days before ovulation and ovulation day (Wilcox 1995, Dunson et al. 1999).
- Ovulation estimate, best evidence first:
    1. basal body temperature shift by the Sensiplan "3 over 6" rule (3 readings above the 6 previous ones,
       the third at least 0.2 °C higher; exception: otherwise a 4th reading above the coverline) -
       ovulation is taken as the day before the first high reading;
    2. positive LH test: ovulation follows the LH surge by about 24-36 h, taken as the next day;
    3. calendar: next expected period minus the luteal phase (14 days by convention, or the user's own mean
       luteal phase when at least 2 cycles have a temperature-confirmed ovulation).
- Fertile cervical mucus (watery / egg-white) logged today or yesterday is treated as "possibly fertile"
  regardless of the calendar (Billings ovulation method).
- Hormonal contraception suppresses or masks ovulation: no fertility estimate is shown.
- A positive pregnancy test after the last period start stops period and fertility predictions.
- For "avoid pregnancy" with >= 6 cycles, the window also covers the calendar (Ogino-Knaus) rule:
  first fertile day = shortest cycle - 18, last fertile day = longest cycle - 11
  (WHO family planning handbook).

This is an estimate, not contraception and not medical advice.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass, field
from datetime import date, timedelta

MIN_CYCLE = 15
MAX_CYCLE = 90
HISTORY = 6  # cycles averaged for predictions
REGULARITY_HISTORY = 12  # about one year, for variability / FIGO regularity
OUTLIER_HIGH = 1.6
OUTLIER_LOW = 0.6
FERTILE_BEFORE = 5  # Wilcox 1995: 5 days before ovulation + ovulation day
FERTILE_AFTER = 1
PEAK_BEFORE = 2
DEFAULT_LUTEAL = 14
LUTEAL_PLAUSIBLE = (7, 19)
OPEN_PERIOD_DAYS = 10
THERMAL_SHIFT = 0.2  # °C, Sensiplan
COVERLINE_READINGS = 6
EPS = 1e-6


@dataclass(frozen=True)
class PeriodSpan:
    start: date
    end: date | None = None


@dataclass
class Signals:
    temps: dict[date, float] = field(default_factory=dict)
    disturbed: set[date] = field(default_factory=set)
    lh_positive: set[date] = field(default_factory=set)
    fertile_mucus: set[date] = field(default_factory=set)
    pregnancy_positive: set[date] = field(default_factory=set)


@dataclass(frozen=True)
class ThermalShift:
    ovulation: date
    first_high: date
    confirmed_on: date
    coverline: float


@dataclass
class Cycle:
    start: date
    length: int | None  # None for the current, unfinished cycle
    period_length: int | None
    excluded: bool = False  # implausible or probably a missed / extra log
    ovulation: date | None = None  # temperature-confirmed
    luteal: int | None = None  # next start - confirmed ovulation


@dataclass
class Stats:
    cycle_length: float
    cycle_length_sd: float | None
    period_length: float
    cycle_min: int | None
    cycle_max: int | None
    variation: int | None  # longest - shortest over the last 12 included cycles
    cycles_used: int
    cycles_total: int
    excluded: int
    luteal_length: float | None  # personal, from confirmed ovulations
    luteal_cycles: int
    irregular: bool


@dataclass
class Prediction:
    today: date
    cycle_day: int | None
    phase: str  # none | period | follicular | fertile | ovulation | luteal | pregnancy | hormonal
    period_ongoing: bool
    last_period_start: date | None
    next_period_start: date | None
    next_period_range: tuple[date, date] | None
    days_until_period: int | None
    late_days: int
    ovulation_date: date | None
    ovulation_source: str | None  # temperature | lh_test | calendar
    ovulation_confirmed: bool
    fertile_start: date | None
    fertile_end: date | None
    peak_start: date | None
    peak_end: date | None
    fertility_today: str  # low | high | peak | unknown
    fertile_mucus_recent: bool
    pregnant: bool
    hormonal: bool
    calendar_rule_applied: bool
    luteal_used: int
    luteal_source: str  # personal | default
    stats: Stats
    shift: ThermalShift | None = None
    future_periods: list[tuple[date, date]] = field(default_factory=list)
    # (fertile start, fertile end, ovulation, peak start, peak end)
    future_fertile: list[tuple[date, date, date, date, date]] = field(default_factory=list)


# ---------------------------------------------------------------- signals
def detect_thermal_shift(
    temps: dict[date, float], cycle_start: date, until: date, disturbed: set[date] | None = None
) -> ThermalShift | None:
    """Sensiplan 3-over-6 rule on undisturbed readings within [cycle_start, until].

    The 6 reference readings must lie within 10 calendar days and the high readings must follow each
    other with at most one missing day; otherwise the rule is not applied.
    """
    disturbed = disturbed or set()
    s = sorted((d, t) for d, t in temps.items() if cycle_start <= d <= until and d not in disturbed)
    n = COVERLINE_READINGS
    for i in range(n, len(s)):
        ref = s[i - n : i]
        if (ref[-1][0] - ref[0][0]).days > 10:
            continue
        coverline = max(t for _, t in ref)
        if s[i][1] <= coverline + EPS or (s[i][0] - ref[-1][0]).days > 2:
            continue
        highs = [s[i]]
        j = i + 1
        while j < len(s) and len(highs) < 4:
            if (s[j][0] - highs[-1][0]).days > 2 or s[j][1] <= coverline + EPS:
                break
            highs.append(s[j])
            if len(highs) == 3 and s[j][1] >= coverline + THERMAL_SHIFT - EPS:
                return ThermalShift(s[i][0] - timedelta(days=1), s[i][0], s[j][0], coverline)
            j += 1
        if len(highs) == 4:  # exception rule: 3rd reading not 0.2 higher, a 4th above the coverline
            return ThermalShift(s[i][0] - timedelta(days=1), s[i][0], highs[3][0], coverline)
    return None


def first_lh_positive(lh: set[date], start: date, until: date) -> date | None:
    days = sorted(d for d in lh if start <= d <= until)
    return days[0] if days else None


# ---------------------------------------------------------------- cycles & statistics
def build_cycles(periods: list[PeriodSpan], signals: Signals | None = None) -> list[Cycle]:
    ps = sorted(periods, key=lambda p: p.start)
    cycles: list[Cycle] = []
    for i, p in enumerate(ps):
        nxt = ps[i + 1].start if i + 1 < len(ps) else None
        plen = (p.end - p.start).days + 1 if p.end else None
        c = Cycle(start=p.start, length=(nxt - p.start).days if nxt else None, period_length=plen)
        if c.length is not None and not (MIN_CYCLE <= c.length <= MAX_CYCLE):
            c.excluded = True
        if signals and nxt and signals.temps:
            shift = detect_thermal_shift(signals.temps, p.start, nxt - timedelta(days=1), signals.disturbed)
            if shift:
                c.ovulation = shift.ovulation
                lut = (nxt - shift.ovulation).days
                if LUTEAL_PLAUSIBLE[0] <= lut <= LUTEAL_PLAUSIBLE[1]:
                    c.luteal = lut
        cycles.append(c)

    plausible = [c for c in cycles if c.length is not None and not c.excluded]
    window = plausible[-REGULARITY_HISTORY:]
    if len(window) >= 4:
        med = statistics.median(c.length for c in window)  # type: ignore[misc]
        for c in window:
            if c.length > OUTLIER_HIGH * med or c.length < OUTLIER_LOW * med:  # type: ignore[operator]
                c.excluded = True
    return cycles


def compute_stats(cycles: list[Cycle], default_cycle: int = 28, default_period: int = 5) -> Stats:
    included = [c for c in cycles if c.length is not None and not c.excluded]
    lengths = [c.length for c in included]  # type: ignore[misc]
    recent = lengths[-HISTORY:]
    year = lengths[-REGULARITY_HISTORY:]
    plens = [c.period_length for c in cycles if c.period_length is not None and 1 <= c.period_length <= 15]
    precent = plens[-HISTORY:]
    luteals = [c.luteal for c in cycles if c.luteal is not None][-HISTORY:]
    sd = statistics.stdev(recent) if len(recent) >= 3 else None
    variation = (max(year) - min(year)) if len(year) >= 3 else None
    return Stats(
        cycle_length=round(statistics.fmean(recent), 1) if recent else float(default_cycle),
        cycle_length_sd=round(sd, 1) if sd is not None else None,
        period_length=round(statistics.fmean(precent), 1) if precent else float(default_period),
        cycle_min=min(year) if year else None,
        cycle_max=max(year) if year else None,
        variation=variation,
        cycles_used=len(recent),
        cycles_total=len([c for c in cycles if c.length is not None]),
        excluded=len([c for c in cycles if c.length is not None and c.excluded]),
        luteal_length=round(statistics.fmean(luteals), 1) if len(luteals) >= 2 else None,
        luteal_cycles=len(luteals),
        irregular=variation is not None and variation > 9,
    )


def _calendar_spread(stats: Stats) -> int:
    if stats.cycles_used < 3 or stats.cycle_length_sd is None:
        return 2
    return min(4, max(1, round(stats.cycle_length_sd)))


def _window(ov: date, spread_before: int, spread_after: int) -> tuple[date, date, date, date]:
    return (
        ov - timedelta(days=FERTILE_BEFORE + spread_before),
        ov + timedelta(days=FERTILE_AFTER + spread_after),
        ov - timedelta(days=PEAK_BEFORE),
        ov,
    )


def _calendar_rule(stats: Stats, cycle_start: date) -> tuple[date, date] | None:
    """Ogino-Knaus calendar rule, only with >= 6 cycles of history."""
    if stats.cycles_used < 6 or stats.cycle_min is None or stats.cycle_max is None:
        return None
    return (
        cycle_start + timedelta(days=stats.cycle_min - 18 - 1),
        cycle_start + timedelta(days=stats.cycle_max - 11 - 1),
    )


# ---------------------------------------------------------------- prediction
def predict(
    periods: list[PeriodSpan],
    today: date,
    *,
    default_cycle: int = 28,
    default_period: int = 5,
    luteal: int = DEFAULT_LUTEAL,
    signals: Signals | None = None,
    temps: dict[date, float] | None = None,
    hormonal: bool = False,
    goal: str = "track",
    horizon: int = 6,
) -> Prediction:
    signals = signals or Signals(temps=temps or {})
    cycles = build_cycles(periods, signals)
    stats = compute_stats(cycles, default_cycle, default_period)
    luteal_source = "personal" if stats.luteal_length is not None else "default"
    luteal_value = round(stats.luteal_length) if stats.luteal_length is not None else luteal

    past = [p for p in sorted(periods, key=lambda p: p.start) if p.start <= today]
    base = dict(
        today=today, cycle_day=None, phase="none", period_ongoing=False, last_period_start=None,
        next_period_start=None, next_period_range=None, days_until_period=None, late_days=0,
        ovulation_date=None, ovulation_source=None, ovulation_confirmed=False, fertile_start=None,
        fertile_end=None, peak_start=None, peak_end=None, fertility_today="unknown",
        fertile_mucus_recent=False, pregnant=False, hormonal=hormonal, calendar_rule_applied=False,
        luteal_used=luteal_value, luteal_source=luteal_source, stats=stats,
    )  # fmt: skip
    if not past:
        return Prediction(**base)  # type: ignore[arg-type]

    last = past[-1]
    cycle_len = max(MIN_CYCLE, round(stats.cycle_length))
    period_len = max(1, round(stats.period_length))
    lut = min(max(luteal_value, 8), cycle_len - 4)
    if last.end is not None:
        period_ongoing = last.start <= today <= last.end
    else:
        period_ongoing = (today - last.start).days < OPEN_PERIOD_DAYS
    cycle_day = (today - last.start).days + 1
    pregnant = any(d >= last.start for d in signals.pregnancy_positive)
    mucus_recent = bool({today, today - timedelta(days=1)} & signals.fertile_mucus)

    common = dict(
        base,
        cycle_day=cycle_day,
        period_ongoing=period_ongoing,
        last_period_start=last.start,
        fertile_mucus_recent=mucus_recent,
        pregnant=pregnant,
    )
    if pregnant:
        return Prediction(**{**common, "phase": "pregnancy"})  # type: ignore[arg-type]

    # ---- ovulation evidence for the current cycle
    shift = detect_thermal_shift(signals.temps, last.start, today, signals.disturbed)
    lh = first_lh_positive(signals.lh_positive, last.start, today)
    calendar_expected = last.start + timedelta(days=cycle_len)
    if shift and not hormonal:
        ov, source = shift.ovulation, "temperature"
    elif lh and not hormonal:
        ov, source = lh + timedelta(days=1), "lh_test"
    else:
        ov, source = calendar_expected - timedelta(days=lut), "calendar"

    # ---- next period
    if source == "calendar" or hormonal:
        expected = calendar_expected
        spread = 2 if stats.cycle_length_sd is None else max(1, round(stats.cycle_length_sd))
    else:  # after ovulation, the luteal phase is the more stable part of the cycle
        expected = ov + timedelta(days=lut)
        spread = 1 if luteal_source == "personal" else 2
    late_days = max(0, (today - expected).days)
    next_start = expected if late_days == 0 else today
    next_range = (expected - timedelta(days=spread), expected + timedelta(days=spread))

    future_periods: list[tuple[date, date]] = []
    start = next_start
    for _ in range(horizon):
        future_periods.append((start, start + timedelta(days=period_len - 1)))
        start += timedelta(days=cycle_len)

    result = dict(
        common,
        next_period_start=next_start,
        next_period_range=next_range,
        days_until_period=(next_start - today).days,
        late_days=late_days,
        future_periods=future_periods,
    )
    if hormonal:
        result["phase"] = "period" if period_ongoing else "hormonal"
        return Prediction(**result)  # type: ignore[arg-type]

    # ---- fertile window of the current cycle
    cal_spread = _calendar_spread(stats)
    cal_ov = calendar_expected - timedelta(days=lut)
    cal_fs, _, _, _ = _window(cal_ov, cal_spread, cal_spread)
    if source == "calendar":
        fs, fe, ps, pe = _window(ov, cal_spread, cal_spread)
    else:
        fs, fe, ps, pe = _window(ov, 0, 0)
        fs = min(fs, cal_fs)  # the window opened before the evidence arrived
    rule_applied = False
    if goal == "avoid":
        rule = _calendar_rule(stats, last.start)
        if rule:
            fs = min(fs, rule[0])
            if source == "calendar":  # once ovulation is observed, the end of the window is known
                fe = max(fe, rule[1])
            rule_applied = True
    fs = max(fs, last.start)

    def future_windows(first_start: date) -> list[tuple[date, date, date, date, date]]:
        out = []
        st = first_start
        for _ in range(horizon):
            o = st + timedelta(days=cycle_len - lut)
            a, b, c, d = _window(o, cal_spread, cal_spread)
            if goal == "avoid":
                r = _calendar_rule(stats, st)
                if r:
                    a, b = min(a, r[0]), max(b, r[1])
            out.append((max(a, st), b, o, c, d))
            st += timedelta(days=cycle_len)
        return out

    current_window = (fs, fe, ov, ps, pe)
    future_fertile = ([current_window] if today <= fe or source != "calendar" else []) + future_windows(
        next_start
    )

    # what to show as "the" fertile window: current one until it is over, then the next one
    if today > fe and source == "calendar":
        fs, fe, ov, ps, pe = future_fertile[0]
        shown_source, confirmed = "calendar", False
    else:
        shown_source, confirmed = source, source == "temperature"

    # ---- fertility today
    if source == "temperature" and shift and today > shift.confirmed_on:
        fertility = "low"  # Sensiplan: infertile after the evening of the confirming reading
    elif current_window[3] <= today <= current_window[4]:
        fertility = "peak"
    elif current_window[0] <= today <= current_window[1]:
        fertility = "high"
    else:
        fertility = "low"
    if mucus_recent and fertility == "low" and not (shift and today > shift.confirmed_on):
        fertility = "high"

    # ---- phase
    cur_fs, cur_fe, cur_ov = current_window[0], current_window[1], current_window[2]
    if period_ongoing:
        phase = "period"
    elif today == cur_ov:
        phase = "ovulation"
    elif source == "temperature" and today > cur_ov:
        phase = "luteal"
    elif cur_fs <= today <= cur_fe:
        phase = "fertile"
    elif today < cur_fs:
        phase = "follicular"
    else:
        phase = "luteal"

    result.update(
        phase=phase,
        ovulation_date=ov,
        ovulation_source=shown_source,
        ovulation_confirmed=confirmed,
        fertile_start=fs,
        fertile_end=fe,
        peak_start=ps,
        peak_end=pe,
        fertility_today=fertility,
        calendar_rule_applied=rule_applied,
        shift=shift,
        future_fertile=future_fertile,
    )
    return Prediction(**result)  # type: ignore[arg-type]


def day_markers(
    periods: list[PeriodSpan], pred: Prediction, start: date, end: date, default_period: int = 5
) -> dict[date, set[str]]:
    """Calendar markers for every day in [start, end]."""
    out: dict[date, set[str]] = {}

    def add(d: date, tag: str) -> None:
        if start <= d <= end:
            out.setdefault(d, set()).add(tag)

    def span(a: date, b: date, tag: str) -> None:
        d = a
        while d <= b:
            add(d, tag)
            d += timedelta(days=1)

    plen = round(pred.stats.period_length or default_period)
    for p in periods:
        if p.end is not None:
            span(p.start, p.end, "period")
        elif pred.period_ongoing and p.start == pred.last_period_start:
            span(p.start, pred.today, "period")
            span(pred.today + timedelta(days=1), p.start + timedelta(days=plen - 1), "period_predicted")
        else:
            span(p.start, p.start + timedelta(days=plen - 1), "period")

    if not pred.pregnant:
        for ps, pe in pred.future_periods:
            d = ps
            while d <= pe:
                if d > pred.today or (d == pred.today and not pred.period_ongoing):
                    add(d, "period_predicted")
                d += timedelta(days=1)
        for fs, fe, ov, pks, pke in pred.future_fertile:
            span(fs, fe, "fertile")
            span(pks, pke, "peak")
            add(ov, "ovulation")

    for tags in out.values():
        if "period" in tags:
            tags.discard("period_predicted")
    return out

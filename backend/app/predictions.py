"""Cycle statistics and predictions. Pure functions, no database access.

Method (calendar + optional basal body temperature):
- A cycle runs from one period start to the day before the next one.
- Average cycle length = mean of the last 6 plausible cycles (15..90 days); defaults otherwise.
- Ovulation is predicted `luteal_length` days before the next expected period.
- The fertile window covers the 5 days before ovulation, ovulation day, and the day after.
- When temperatures are logged, a thermal shift ("3 over 6" rule) confirms ovulation
  in the current cycle.

This is an estimate, not contraception and not medical advice.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass, field
from datetime import date, timedelta

MIN_CYCLE = 15
MAX_CYCLE = 90
HISTORY = 6
FERTILE_BEFORE = 5
FERTILE_AFTER = 1
THERMAL_SHIFT = 0.2  # °C above the max of the 6 previous readings


@dataclass(frozen=True)
class PeriodSpan:
    start: date
    end: date | None = None


@dataclass
class Cycle:
    start: date
    length: int | None  # None for the current, unfinished cycle
    period_length: int | None


@dataclass
class Stats:
    cycle_length: float
    cycle_length_sd: float | None
    period_length: float
    cycle_min: int | None
    cycle_max: int | None
    cycles_used: int
    irregular: bool


@dataclass
class Prediction:
    today: date
    cycle_day: int | None
    phase: str  # none | period | follicular | fertile | ovulation | luteal
    period_ongoing: bool
    last_period_start: date | None
    next_period_start: date | None
    next_period_range: tuple[date, date] | None
    days_until_period: int | None
    late_days: int
    ovulation_date: date | None
    ovulation_confirmed: bool
    fertile_start: date | None
    fertile_end: date | None
    stats: Stats
    future_periods: list[tuple[date, date]] = field(default_factory=list)
    future_fertile: list[tuple[date, date, date]] = field(default_factory=list)  # start, end, ovulation


def build_cycles(periods: list[PeriodSpan]) -> list[Cycle]:
    ps = sorted(periods, key=lambda p: p.start)
    cycles: list[Cycle] = []
    for i, p in enumerate(ps):
        nxt = ps[i + 1].start if i + 1 < len(ps) else None
        plen = (p.end - p.start).days + 1 if p.end else None
        cycles.append(Cycle(start=p.start, length=(nxt - p.start).days if nxt else None, period_length=plen))
    return cycles


def compute_stats(cycles: list[Cycle], default_cycle: int = 28, default_period: int = 5) -> Stats:
    lengths = [c.length for c in cycles if c.length is not None and MIN_CYCLE <= c.length <= MAX_CYCLE]
    recent = lengths[-HISTORY:]
    plens = [c.period_length for c in cycles if c.period_length is not None and 1 <= c.period_length <= 15]
    precent = plens[-HISTORY:]
    sd = statistics.pstdev(recent) if len(recent) >= 2 else None
    return Stats(
        cycle_length=round(statistics.fmean(recent), 1) if recent else float(default_cycle),
        cycle_length_sd=round(sd, 1) if sd is not None else None,
        period_length=round(statistics.fmean(precent), 1) if precent else float(default_period),
        cycle_min=min(lengths) if lengths else None,
        cycle_max=max(lengths) if lengths else None,
        cycles_used=len(recent),
        irregular=bool(len(recent) >= 3 and (max(recent) - min(recent)) > 7),
    )


def detect_thermal_shift(temps: dict[date, float], cycle_start: date, until: date) -> date | None:
    """Return the estimated ovulation day (day before the first of 3 high readings), or None.

    Rule: three consecutive readings each above the max of the 6 readings before them
    by at least THERMAL_SHIFT °C (the third one counted at the threshold).
    """
    series = sorted((d, t) for d, t in temps.items() if cycle_start <= d <= until)
    for i in range(6, len(series) - 2):
        baseline = max(t for _, t in series[i - 6 : i])
        trio = series[i : i + 3]
        if all(t > baseline for _, t in trio) and trio[-1][1] >= baseline + THERMAL_SHIFT:
            return trio[0][0] - timedelta(days=1)
    return None


def predict(
    periods: list[PeriodSpan],
    today: date,
    *,
    default_cycle: int = 28,
    default_period: int = 5,
    luteal: int = 14,
    temps: dict[date, float] | None = None,
    horizon: int = 6,
) -> Prediction:
    cycles = build_cycles(periods)
    stats = compute_stats(cycles, default_cycle, default_period)
    empty = Prediction(
        today=today,
        cycle_day=None,
        phase="none",
        period_ongoing=False,
        last_period_start=None,
        next_period_start=None,
        next_period_range=None,
        days_until_period=None,
        late_days=0,
        ovulation_date=None,
        ovulation_confirmed=False,
        fertile_start=None,
        fertile_end=None,
        stats=stats,
    )
    past = [p for p in sorted(periods, key=lambda p: p.start) if p.start <= today]
    if not past:
        return empty

    last = past[-1]
    cycle_len = max(MIN_CYCLE, round(stats.cycle_length))
    period_len = max(1, round(stats.period_length))
    luteal = min(max(luteal, 8), cycle_len - 4)

    if last.end is not None:
        period_ongoing = last.start <= today <= last.end
    else:
        # open period: considered ongoing for up to 10 days, then treated as ended at the usual length
        period_ongoing = (today - last.start).days < 10

    cycle_day = (today - last.start).days + 1
    expected = last.start + timedelta(days=cycle_len)
    late_days = max(0, (today - expected).days)
    # Once late, the next period is expected "any day now": show it as today.
    next_start = expected if late_days == 0 else today
    spread = max(1, round(stats.cycle_length_sd or 2))
    next_range = (expected - timedelta(days=spread), expected + timedelta(days=spread))

    # Ovulation for the current cycle
    confirmed = None
    if temps:
        confirmed = detect_thermal_shift(temps, last.start, today)
    ovulation = confirmed or (expected - timedelta(days=luteal))
    fertile_start = ovulation - timedelta(days=FERTILE_BEFORE)
    fertile_end = ovulation + timedelta(days=FERTILE_AFTER)

    # If the current cycle's fertile window is already behind us, show the next one.
    if today > fertile_end and not confirmed:
        nov = next_start + timedelta(days=cycle_len - luteal)
        show_ov, show_fs, show_fe = (
            nov,
            nov - timedelta(days=FERTILE_BEFORE),
            nov + timedelta(days=FERTILE_AFTER),
        )
        confirmed_shown = False
    else:
        show_ov, show_fs, show_fe = ovulation, fertile_start, fertile_end
        confirmed_shown = confirmed is not None

    if period_ongoing:
        phase = "period"
    elif ovulation == today:
        phase = "ovulation"
    elif fertile_start <= today <= fertile_end:
        phase = "fertile"
    elif today < fertile_start:
        phase = "follicular"
    else:
        phase = "luteal"

    future_periods: list[tuple[date, date]] = []
    future_fertile: list[tuple[date, date, date]] = []
    if not (fertile_end < today):
        future_fertile.append((fertile_start, fertile_end, ovulation))
    start = next_start
    for _ in range(horizon):
        future_periods.append((start, start + timedelta(days=period_len - 1)))
        nxt = start + timedelta(days=cycle_len)
        ov = nxt - timedelta(days=luteal)
        future_fertile.append((ov - timedelta(days=FERTILE_BEFORE), ov + timedelta(days=FERTILE_AFTER), ov))
        start = nxt

    return Prediction(
        today=today,
        cycle_day=cycle_day,
        phase=phase,
        period_ongoing=period_ongoing,
        last_period_start=last.start,
        next_period_start=next_start,
        next_period_range=next_range,
        days_until_period=(next_start - today).days,
        late_days=late_days,
        ovulation_date=show_ov,
        ovulation_confirmed=confirmed_shown,
        fertile_start=show_fs,
        fertile_end=show_fe,
        stats=stats,
        future_periods=future_periods,
        future_fertile=future_fertile,
    )


def day_markers(
    periods: list[PeriodSpan], pred: Prediction, start: date, end: date, default_period: int = 5
) -> dict[date, set[str]]:
    """Calendar markers for every day in [start, end]."""
    out: dict[date, set[str]] = {}

    def add(d: date, tag: str) -> None:
        if start <= d <= end:
            out.setdefault(d, set()).add(tag)

    for p in periods:
        if p.end is not None:
            p_end = p.end
        elif pred.period_ongoing and p.start == pred.last_period_start:
            p_end = max(pred.today, p.start + timedelta(days=round(pred.stats.period_length) - 1))
            # days after today are only predicted
            for i in range((p_end - pred.today).days):
                add(pred.today + timedelta(days=i + 1), "period_predicted")
            p_end = pred.today
        else:
            p_end = p.start + timedelta(days=round(pred.stats.period_length or default_period) - 1)
        d = p.start
        while d <= p_end:
            add(d, "period")
            d += timedelta(days=1)

    for ps, pe in pred.future_periods:
        d = ps
        while d <= pe:
            if d > pred.today or (d == pred.today and not pred.period_ongoing):
                add(d, "period_predicted")
            d += timedelta(days=1)

    for fs, fe, ov in pred.future_fertile:
        d = fs
        while d <= fe:
            add(d, "fertile")
            d += timedelta(days=1)
        add(ov, "ovulation")

    for d in list(out):
        if "period" in out[d]:
            out[d].discard("period_predicted")
    return out

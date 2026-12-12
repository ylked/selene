"""Cycle health checks (FIGO 2018) and personal symptom patterns. Pure functions.

FIGO System 1 for normal uterine bleeding in the reproductive years
(Munro et al., Int J Gynaecol Obstet 2018):
- frequency: normal 24-38 days; < 24 frequent; > 38 infrequent; no bleeding for 90 days: absent (amenorrhoea)
- duration: normal up to 8 days; > 8 days prolonged
- regularity: shortest-to-longest cycle variation of up to 7-9 days is regular (7 days for ages 26-41,
  9 days for 18-25 and 42-45); larger is irregular.
Findings need at least 3 completed cycles, except duration and absence.
Patterns only describe the user's own logs and always report how many cycles they rest on.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass
from datetime import date, timedelta

from .predictions import Cycle, Prediction, Stats

FREQ_MIN, FREQ_MAX = 24, 38
DURATION_MAX = 8
REGULAR_MAX, REGULAR_MAX_LENIENT = 7, 9
ABSENT_DAYS = 90
MIN_CYCLES = 3


@dataclass
class Finding:
    topic: str  # frequency | regularity | duration | absent
    status: str  # normal | borderline | attention
    code: str
    value: float | None = None
    cycles: int = 0


def health_findings(stats: Stats, cycles: list[Cycle], pred: Prediction) -> list[Finding]:
    out: list[Finding] = []
    if pred.last_period_start and not pred.pregnant:
        since = (pred.today - pred.last_period_start).days
        if since >= ABSENT_DAYS:
            out.append(Finding("absent", "attention", "absent", since))
    if stats.cycles_used >= MIN_CYCLES:
        avg = stats.cycle_length
        code = "frequent" if avg < FREQ_MIN else "infrequent" if avg > FREQ_MAX else "normal"
        out.append(
            Finding("frequency", "normal" if code == "normal" else "attention", code, avg, stats.cycles_used)
        )
    if stats.variation is not None:
        v = stats.variation
        n = min(stats.cycles_total - stats.excluded, 12)
        if v <= REGULAR_MAX:
            out.append(Finding("regularity", "normal", "regular", v, n))
        elif v <= REGULAR_MAX_LENIENT:
            out.append(Finding("regularity", "borderline", "borderline", v, n))
        else:
            out.append(Finding("regularity", "attention", "irregular", v, n))
    durations = [c.period_length for c in cycles if c.period_length is not None][-6:]
    if durations:
        longest = max(durations)
        out.append(
            Finding(
                "duration",
                "attention" if longest > DURATION_MAX else "normal",
                "prolonged" if longest > DURATION_MAX else "normal",
                longest,
                len(durations),
            )
        )
    return out


@dataclass
class Pattern:
    kind: str  # symptom | mood
    key: str
    anchor: str  # period (cycle days from start) | premenstrual (days before next period) | cycle
    lo: int
    hi: int
    cycles_with: int
    cycles_tracked: int
    upcoming: bool = False


def _quartiles(values: list[int]) -> tuple[int, int]:
    if len(values) < 4:
        return min(values), max(values)
    q = statistics.quantiles(values, n=4, method="inclusive")
    return round(q[0]), round(q[2])


def symptom_patterns(
    cycles: list[Cycle],
    logs: list[tuple[date, list[str], list[str]]],
    pred: Prediction,
    max_cycles: int = 6,
) -> list[Pattern]:
    done = [c for c in cycles if c.length is not None and not c.excluded][-max_cycles:]
    by_cycle: list[tuple[Cycle, list[tuple[date, list[str], list[str]]]]] = []
    for c in done:
        end = c.start + timedelta(days=c.length)  # type: ignore[arg-type]
        entries = [x for x in logs if c.start <= x[0] < end]
        if entries:
            by_cycle.append((c, entries))
    tracked = len(by_cycle)
    if tracked < MIN_CYCLES:
        return []

    occurrences: dict[tuple[str, str], list[tuple[int, int, int]]] = {}  # (cycle idx, day, days before next)
    for idx, (c, entries) in enumerate(by_cycle):
        nxt = c.start + timedelta(days=c.length)  # type: ignore[arg-type]
        for d, symptoms, moods in entries:
            for kind, items in (("symptom", symptoms), ("mood", moods)):
                for k in items:
                    occurrences.setdefault((kind, k), []).append(
                        (idx, (d - c.start).days + 1, (nxt - d).days)
                    )

    patterns: list[Pattern] = []
    for (kind, key), occ in occurrences.items():
        n_cycles = len({o[0] for o in occ})
        if n_cycles < 2 or n_cycles / tracked < 0.5:
            continue
        days = [o[1] for o in occ]
        before = [o[2] for o in occ]
        if sum(d <= 7 for d in days) / len(days) >= 0.7:
            lo, hi = _quartiles(days)
            anchor = "period"
        elif sum(b <= 10 for b in before) / len(before) >= 0.7:
            lo, hi = _quartiles(before)
            anchor = "premenstrual"
        else:
            lo, hi = _quartiles(days)
            if hi - lo > 7:
                continue  # no consistent timing: not a pattern
            anchor = "cycle"
        patterns.append(Pattern(kind, key, anchor, lo, hi, n_cycles, tracked))

    # does the typical window overlap the next 3 days of the current cycle?
    if pred.last_period_start and not pred.pregnant:
        soon = (pred.today, pred.today + timedelta(days=2))
        for p in patterns:
            if p.anchor == "premenstrual":
                if pred.next_period_start is None or pred.late_days:
                    continue
                a = pred.next_period_start - timedelta(days=p.hi)
                b = pred.next_period_start - timedelta(days=p.lo)
            else:
                a = pred.last_period_start + timedelta(days=p.lo - 1)
                b = pred.last_period_start + timedelta(days=p.hi - 1)
            p.upcoming = a <= soon[1] and soon[0] <= b
    patterns.sort(key=lambda p: (-p.cycles_with / p.cycles_tracked, -p.cycles_with, p.key))
    return patterns

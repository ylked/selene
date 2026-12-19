import type { Period } from './api'
import { addDays } from './dates'

export type Span = { start_date: string; end_date: string | null }

/** Days shown as period days when editing: recorded periods, an open one up to today
 *  (at most its usual length). */
export function periodDays(periods: Period[], today: string, periodLength: number): Set<string> {
  const out = new Set<string>()
  for (const p of periods) {
    let end = p.end_date
    if (!end) {
      const usual = addDays(p.start_date, periodLength - 1)
      end = usual < today ? usual : today
      if (end < p.start_date) end = p.start_date
    }
    for (let d = p.start_date; d <= end; d = addDays(d, 1)) out.add(d)
  }
  return out
}

/** Consecutive marked days become periods. A run reaching today stays open (still going), unless the
 *  existing period with that start had explicitly ended today. */
export function spansFrom(days: Set<string>, periods: Period[], today: string): Span[] {
  const sorted = [...days].filter((d) => d <= today).sort()
  const spans: Span[] = []
  for (const d of sorted) {
    const last = spans[spans.length - 1]
    if (last && addDays(last.end_date!, 1) === d) last.end_date = d
    else spans.push({ start_date: d, end_date: d })
  }
  for (const s of spans) {
    const before = periods.find((p) => p.start_date === s.start_date)
    if (s.end_date === today && before?.end_date !== today) s.end_date = null
  }
  return spans
}

/** True when the edit changes nothing (so Save can stay disabled). */
export function sameSpans(a: Span[], periods: Period[]): boolean {
  const key = (x: Span[]) => x.map((p) => `${p.start_date}/${p.end_date}`).sort().join(',')
  return key(a) === key(periods)
}

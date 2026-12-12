// Calendar dates are handled as ISO strings (YYYY-MM-DD) in the user's zone; arithmetic is done in UTC
// so that daylight-saving changes never shift a day.

export function parseISO(d: string): Date {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day))
}

export function toISO(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function addDays(d: string, n: number): string {
  const x = parseISO(d)
  x.setUTCDate(x.getUTCDate() + n)
  return toISO(x)
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseISO(a).getTime() - parseISO(b).getTime()) / 86_400_000)
}

/** Today in a given IANA time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function monthStart(d: string): string {
  return d.slice(0, 8) + '01'
}

export function addMonths(d: string, n: number): string {
  const x = parseISO(monthStart(d))
  x.setUTCMonth(x.getUTCMonth() + n)
  return toISO(x)
}

/** Monday-first grid of weeks covering the month of `d`; days outside the month are null. */
export function monthGrid(d: string): (string | null)[][] {
  const first = parseISO(monthStart(d))
  const month = first.getUTCMonth()
  const offset = (first.getUTCDay() + 6) % 7
  const weeks: (string | null)[][] = []
  let week: (string | null)[] = Array(offset).fill(null)
  const cur = new Date(first)
  while (cur.getUTCMonth() === month) {
    week.push(toISO(cur))
    if (week.length === 7) {
      weeks.push(week)
      week = []
    }
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  if (week.length) weeks.push([...week, ...Array(7 - week.length).fill(null)])
  return weeks
}

export function fmt(d: string, locale: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' }).format(parseISO(d))
}

export const fmtShort = (d: string, locale: string) => fmt(d, locale, { day: 'numeric', month: 'short' })
export const fmtLong = (d: string, locale: string) =>
  fmt(d, locale, { weekday: 'long', day: 'numeric', month: 'long' })

export function weekdayNames(locale: string): string[] {
  // 2024-01-01 was a Monday
  return Array.from({ length: 7 }, (_, i) => fmt(addDays('2024-01-01', i), locale, { weekday: 'narrow' }))
}

export const cToF = (c: number) => Math.round((c * 9) / 5 * 100 + 3200) / 100
export const fToC = (f: number) => Math.round(((f - 32) * 5) / 9 * 100) / 100

/** "12 – 18 Dec", collapsing the shared month like native apps do. */
export function fmtRange(a: string, b: string, locale: string): string {
  const f = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return a === b ? f.format(parseISO(a)) : f.formatRange(parseISO(a), parseISO(b))
}

export const fmtDay = (d: string, locale: string) => fmt(d, locale, { weekday: 'short', day: 'numeric', month: 'short' })

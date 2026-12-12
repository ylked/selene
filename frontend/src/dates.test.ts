import { describe, expect, it } from 'vitest'
import { addDays, addMonths, cToF, diffDays, fToC, monthGrid, todayIn, weekdayNames } from './dates'

describe('dates', () => {
  it('adds days across months, years and DST changes', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30') // EU DST switch
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('computes day differences', () => {
    expect(diffDays('2026-03-01', '2026-02-01')).toBe(28)
    expect(diffDays('2026-02-01', '2026-03-01')).toBe(-28)
  })

  it('adds months from the first of the month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-01')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-01')
  })

  it('builds a Monday-first month grid', () => {
    const g = monthGrid('2026-02-10') // 1 Feb 2026 is a Sunday
    expect(g[0].slice(0, 6)).toEqual([null, null, null, null, null, null])
    expect(g[0][6]).toBe('2026-02-01')
    expect(g.flat().filter(Boolean)).toHaveLength(28)
    expect(g.every((w) => w.length === 7)).toBe(true)
  })

  it('gives today in a time zone', () => {
    const now = new Date('2026-06-30T23:30:00Z')
    expect(todayIn('Europe/Zurich', now)).toBe('2026-07-01')
    expect(todayIn('America/New_York', now)).toBe('2026-06-30')
  })

  it('converts temperatures', () => {
    expect(cToF(36.5)).toBe(97.7)
    expect(fToC(97.7)).toBe(36.5)
  })

  it('names weekdays starting on Monday', () => {
    expect(weekdayNames('en')[0]).toBe('M')
    expect(weekdayNames('fr')).toHaveLength(7)
  })
})

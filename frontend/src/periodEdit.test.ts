import { describe, expect, it } from 'vitest'
import type { Period } from './api'
import { periodDays, sameSpans, spansFrom } from './periodEdit'

const P = (start_date: string, end_date: string | null, id = start_date): Period => ({ id, start_date, end_date })
const today = '2026-12-19'

describe('periodDays', () => {
  it('expands closed periods and caps open ones at today or their usual length', () => {
    const days = periodDays([P('2026-11-20', '2026-11-22'), P('2026-12-17', null)], today, 5)
    expect([...days].sort()).toEqual(['2026-11-20', '2026-11-21', '2026-11-22', '2026-12-17', '2026-12-18', '2026-12-19'])
    expect(periodDays([P('2026-12-01', null)], today, 5).size).toBe(5)
  })
})

describe('spansFrom', () => {
  it('turns runs of days into periods', () => {
    const days = new Set(['2026-11-21', '2026-11-20', '2026-11-22', '2026-11-25'])
    expect(spansFrom(days, [], today)).toEqual([
      { start_date: '2026-11-20', end_date: '2026-11-22' },
      { start_date: '2026-11-25', end_date: '2026-11-25' },
    ])
  })
  it('keeps a period reaching today open, unless it was ended today', () => {
    const days = new Set(['2026-12-18', '2026-12-19'])
    expect(spansFrom(days, [], today)).toEqual([{ start_date: '2026-12-18', end_date: null }])
    expect(spansFrom(days, [P('2026-12-18', '2026-12-19')], today)).toEqual([{ start_date: '2026-12-18', end_date: '2026-12-19' }])
  })
  it('ignores future days', () => {
    expect(spansFrom(new Set(['2026-12-25']), [], today)).toEqual([])
  })
  it('round-trips unchanged history', () => {
    const periods = [P('2026-11-20', '2026-11-24'), P('2026-12-17', null)]
    expect(sameSpans(spansFrom(periodDays(periods, today, 5), periods, today), periods)).toBe(true)
  })
})

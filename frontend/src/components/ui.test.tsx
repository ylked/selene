import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Prediction } from '../api'
import { CycleRing } from './CycleRing'
import { Segmented, SwitchRow } from './ui'

afterEach(cleanup)

const basePred: Prediction = {
  today: '2026-05-05', cycle_day: 13, phase: 'fertile', period_ongoing: false, last_period_start: '2026-04-23',
  next_period_start: '2026-05-21', next_period_range: ['2026-05-20', '2026-05-22'], days_until_period: 16, late_days: 0,
  ovulation_date: '2026-05-07', ovulation_source: 'calendar', ovulation_confirmed: false,
  fertile_start: '2026-05-01', fertile_end: '2026-05-09', peak_start: '2026-05-05', peak_end: '2026-05-07',
  fertility_today: 'peak', fertile_mucus_recent: false, pregnant: false, hormonal: false, calendar_rule_applied: false,
  luteal_used: 14, luteal_source: 'default',
  stats: {
    cycle_length: 28, cycle_length_sd: 0, period_length: 5, cycle_min: 28, cycle_max: 28, variation: 0,
    cycles_used: 4, cycles_total: 4, excluded: 0, luteal_length: null, luteal_cycles: 0, irregular: false,
  },
}

describe('CycleRing', () => {
  it('draws period, fertile window, peak and today', () => {
    const { container } = render(<CycleRing pred={basePred}><p>x</p></CycleRing>)
    expect(container.querySelector('.ring-period')).not.toBeNull()
    expect(container.querySelector('.ring-fertile')).not.toBeNull()
    expect(container.querySelector('.ring-peak')).not.toBeNull()
    expect(container.querySelector('.ring-today')).not.toBeNull()
  })
  it('draws no fertility arcs under hormonal contraception', () => {
    const pred = { ...basePred, hormonal: true, fertile_start: null, fertile_end: null, peak_start: null, peak_end: null }
    const { container } = render(<CycleRing pred={pred}><p>x</p></CycleRing>)
    expect(container.querySelector('.ring-fertile')).toBeNull()
    expect(container.querySelector('.ring-peak')).toBeNull()
  })
  it('draws only the track without data', () => {
    const { container } = render(<CycleRing pred={{ ...basePred, cycle_day: null }}><p>x</p></CycleRing>)
    expect(container.querySelector('.ring-period')).toBeNull()
  })
})

describe('SwitchRow', () => {
  it('is a labelled switch', () => {
    const onChange = vi.fn()
    render(<SwitchRow label="Pill" sub="hint" checked={false} onChange={onChange} />)
    const sw = screen.getByRole('switch', { name: 'Pill' })
    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })
})

describe('Segmented', () => {
  it('selects one option', () => {
    const onChange = vi.fn()
    render(<Segmented legend="Theme" options={['a', 'b'] as const} value="a" label={(v) => v.toUpperCase()} onChange={onChange} />)
    expect((screen.getByRole('radio', { name: 'A' }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'B' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
})

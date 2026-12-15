import { describe, expect, it } from 'vitest'
import type { ShareReceived } from './api'
import { pickSubject, withOf } from './viewing'

const share = (owner_id: string): ShareReceived => ({
  id: `s-${owner_id}`, owner_id, name: owner_id, notify: true, since: null,
  settings: { goal: 'track', cycle_length: 28, period_length: 5, temp_unit: 'C', track_pill: false, hormonal_contraception: false },
})

describe('pickSubject', () => {
  const received = [share('a'), share('b')]
  it('keeps a remembered cycle that is still shared', () => expect(pickSubject(received, 'b', true)?.owner_id).toBe('b'))
  it('shows your own cycle by default', () => {
    expect(pickSubject(received, null, true)).toBeNull()
    expect(pickSubject(received, 'me', true)).toBeNull()
  })
  it('falls back to the first shared cycle for partner-only accounts', () => {
    expect(pickSubject(received, 'me', false)?.owner_id).toBe('a')
    expect(pickSubject(received, 'gone', false)?.owner_id).toBe('a')
    expect(pickSubject([], null, false)).toBeNull()
  })
  it('forgets a share that was revoked', () => expect(pickSubject([share('a')], 'b', true)).toBeNull())
})

describe('withOf', () => {
  it('adds the owner only when viewing someone else', () => {
    expect(withOf('/api/predictions', undefined)).toBe('/api/predictions')
    expect(withOf('/api/predictions', 'x')).toBe('/api/predictions?of=x')
    expect(withOf('/api/calendar?from=a&to=b', 'x y')).toBe('/api/calendar?from=a&to=b&of=x%20y')
  })
})

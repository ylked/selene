import { describe, expect, it } from 'vitest'
import { urlBase64ToUint8Array } from './pwa'
import { niceTicks } from './components/Charts'

describe('push helpers', () => {
  it('decodes url-safe base64 VAPID keys', () => {
    const bytes = urlBase64ToUint8Array('AQID_-8')
    expect(Array.from(bytes)).toEqual([1, 2, 3, 255, 239])
  })
})

describe('chart ticks', () => {
  it('produces round, increasing ticks', () => {
    expect(niceTicks(0, 33, 4)).toEqual([0, 10, 20, 30])
    const t = niceTicks(36.2, 36.9, 4)
    expect(t.every((v, i) => i === 0 || v > t[i - 1])).toBe(true)
  })
})

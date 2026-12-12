import { describe, expect, it } from 'vitest'
import { emptyLog } from './api'

describe('emptyLog', () => {
  it('has exactly the fields the API accepts (DayLogIn, extra=forbid)', () => {
    expect(Object.keys(emptyLog()).sort()).toEqual([
      'energy', 'flow', 'moods', 'mucus', 'notes', 'ovulation_test', 'pill_taken', 'pregnancy_test', 'sex',
      'sleep_hours', 'symptoms', 'temp_disturbed', 'temperature', 'weight',
    ])
  })
})

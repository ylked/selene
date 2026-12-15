import { describe, expect, it } from 'vitest'
import { FLOW, MOODS, MUCUS, SYMPTOMS } from './api'
import { messages, translate, type MessageKey } from './i18n'

describe('i18n', () => {
  it('has the same keys in every language, none empty', () => {
    const en = Object.keys(messages.en).sort()
    expect(Object.keys(messages.fr).sort()).toEqual(en)
    for (const loc of ['en', 'fr'] as const) {
      for (const [k, v] of Object.entries(messages[loc])) expect(v.trim(), `${loc}:${k}`).not.toBe('')
    }
  })

  it('has a label for every vocabulary value', () => {
    const keys = new Set(Object.keys(messages.en))
    for (const v of FLOW) expect(keys.has(`flow.${v}`)).toBe(true)
    for (const v of SYMPTOMS) expect(keys.has(`symptom.${v}`)).toBe(true)
    for (const v of MOODS) expect(keys.has(`mood.${v}`)).toBe(true)
    for (const v of MUCUS) expect(keys.has(`mucus.${v}`)).toBe(true)
  })

  it('interpolates variables', () => {
    expect(translate('en', 'common.days', { n: 3 })).toBe('3 days')
    expect(translate('fr', 'settings.import_done', { p: 1, l: 2 })).toBe('1 règle(s) et 2 jour(s) importés.')
    expect(translate('en', 'nope' as MessageKey)).toBe('nope')
  })
})

describe('message keys used with dynamic suffixes', () => {
  const findings: Record<string, string[]> = {
    frequency: ['normal', 'frequent', 'infrequent'],
    regularity: ['regular', 'borderline', 'irregular'],
    duration: ['normal', 'prolonged'],
    absent: ['absent'],
  }
  const keys = [
    ...Object.entries(findings).flatMap(([topic, codes]) => codes.flatMap((c) => [`finding.${topic}.${c}`, `finding.${topic}.${c}.text`])),
    ...['period', 'premenstrual', 'cycle'].flatMap((a) => [`pattern.${a}`, `pattern.${a}_one`]),
    ...['low', 'high', 'peak', 'unknown'].map((f) => `fertility.${f}`),
    ...['none', 'period', 'follicular', 'fertile', 'ovulation', 'luteal', 'pregnancy', 'hormonal'].map((p) => `phase.${p}`),
    ...['calendar', 'lh_test', 'temperature'].map((s) => `ovsrc.${s}`),
    ...['period', 'period_predicted', 'fertile', 'peak', 'ovulation'].map((m) => `mark.${m}`),
  ]
  it.each(keys)('%s exists in both languages', (k) => {
    expect(messages.en).toHaveProperty([k])
    expect(messages.fr).toHaveProperty([k])
  })
})

describe('French elision before names', () => {
  it('elides de before a vowel only', () => {
    expect(translate('fr', 'share.cycle_of', { name: 'Alice' })).toBe('Cycle d’Alice')
    expect(translate('fr', 'share.cycle_of', { name: 'Émilie' })).toBe('Cycle d’Émilie')
    expect(translate('fr', 'share.cycle_of', { name: 'Marie' })).toBe('Cycle de Marie')
    expect(translate('en', 'share.cycle_of', { name: 'Alice' })).toBe('Alice’s cycle')
  })
})

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (res.status === 401 && !location.pathname.startsWith('/login')) {
    const next = encodeURIComponent(location.pathname + location.search)
    location.assign(`/login?next=${next}`)
    throw new ApiError(401, 'not authenticated')
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const j = await res.json()
      detail = typeof j.detail === 'string' ? j.detail : (j.detail?.[0]?.msg ?? detail)
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  del: <T = void>(path: string) => request<T>('DELETE', path),
}

// ---------------------------------------------------------------- types
export type Settings = {
  locale: 'fr' | 'en'
  timezone: string
  theme: 'system' | 'light' | 'dark'
  goal: 'track' | 'conceive' | 'avoid'
  cycle_length: number
  period_length: number
  luteal_length: number
  temp_unit: 'C' | 'F'
  track_pill: boolean
  hormonal_contraception: boolean
  onboarded: boolean
  tracks_cycle: boolean
  notify_time: string
  notify_period_upcoming: boolean
  period_upcoming_days: number
  notify_period_late: boolean
  notify_fertile: boolean
  notify_pill: boolean
  pill_time: string
  notify_daily_log: boolean
  daily_log_time: string
  discreet_notifications: boolean
  email_notifications: boolean
}

export type Me = { id: string; email: string | null; name: string | null; settings: Settings; email_available: boolean }

export type SharedSettings = Pick<Settings, 'goal' | 'cycle_length' | 'period_length' | 'temp_unit' | 'track_pill' | 'hormonal_contraception'>

export type ShareReceived = { id: string; owner_id: string; name: string; notify: boolean; since: string | null; settings: SharedSettings }
export type ShareGiven =
  | { id: string; pending: true; expires_at: string }
  | { id: string; pending: false; name: string; email: string | null; since: string | null }
export type Shares = { given: ShareGiven[]; received: ShareReceived[] }

export type Period = { id: string; start_date: string; end_date: string | null }

export type DayLog = {
  flow: string | null
  symptoms: string[]
  moods: string[]
  energy: string | null
  mucus: string | null
  temperature: number | null
  temp_disturbed: boolean | null
  sleep_hours: number | null
  weight: number | null
  sex: string | null
  ovulation_test: string | null
  pregnancy_test: string | null
  pill_taken: boolean | null
  notes: string | null
}

export type DayLogOut = DayLog & { date: string }

export type CycleStats = {
  cycle_length: number
  cycle_length_sd: number | null
  period_length: number
  cycle_min: number | null
  cycle_max: number | null
  variation: number | null
  cycles_used: number
  cycles_total: number
  excluded: number
  luteal_length: number | null
  luteal_cycles: number
  irregular: boolean
}

export type Phase = 'none' | 'period' | 'follicular' | 'fertile' | 'ovulation' | 'luteal' | 'pregnancy' | 'hormonal'

export type Prediction = {
  today: string
  cycle_day: number | null
  phase: Phase
  period_ongoing: boolean
  last_period_start: string | null
  next_period_start: string | null
  next_period_range: [string, string] | null
  days_until_period: number | null
  late_days: number
  ovulation_date: string | null
  ovulation_source: 'temperature' | 'lh_test' | 'calendar' | null
  ovulation_confirmed: boolean
  fertile_start: string | null
  fertile_end: string | null
  peak_start: string | null
  peak_end: string | null
  fertility_today: 'low' | 'high' | 'peak' | 'unknown'
  fertile_mucus_recent: boolean
  pregnant: boolean
  hormonal: boolean
  calendar_rule_applied: boolean
  luteal_used: number
  luteal_source: 'personal' | 'default'
  stats: CycleStats
}

export type CalendarDays = { days: Record<string, string[]> }

export type Stats = {
  cycles: {
    start: string
    length: number | null
    period_length: number | null
    excluded: boolean
    ovulation: string | null
    luteal: number | null
  }[]
  symptoms: [string, number][]
  moods: [string, number][]
  temperatures: { date: string; value: number; disturbed: boolean }[]
  coverline: number | null
  cycle_start: string | null
  ovulation_date: string | null
  ovulation_confirmed: boolean
  logged_days: number
}

export type Finding = {
  topic: 'frequency' | 'regularity' | 'duration' | 'absent'
  status: 'normal' | 'borderline' | 'attention'
  code: string
  value: number | null
  cycles: number
}

export type Pattern = {
  kind: 'symptom' | 'mood'
  key: string
  anchor: 'period' | 'premenstrual' | 'cycle'
  lo: number
  hi: number
  cycles_with: number
  cycles_tracked: number
  upcoming: boolean
}

export type Insights = { health: Finding[]; patterns: Pattern[] }

export const FLOW = ['spotting', 'light', 'medium', 'heavy'] as const
export const SYMPTOMS = [
  'cramps', 'headache', 'migraine', 'bloating', 'breast_tenderness', 'acne', 'backache', 'fatigue',
  'nausea', 'cravings', 'insomnia', 'dizziness', 'diarrhea', 'constipation', 'hot_flashes',
  'joint_pain', 'ovulation_pain',
] as const
export const MOODS = [
  'happy', 'calm', 'energetic', 'sensitive', 'sad', 'anxious', 'irritable', 'stressed',
  'mood_swings', 'libido_high', 'libido_low',
] as const
export const ENERGY = ['low', 'normal', 'high'] as const
export const MUCUS = ['dry', 'sticky', 'creamy', 'watery', 'egg_white'] as const
export const SEX = ['protected', 'unprotected'] as const
export const OVULATION_TEST = ['negative', 'positive'] as const
export const PREGNANCY_TEST = ['negative', 'positive', 'faint'] as const

export const emptyLog = (): DayLog => ({
  flow: null, symptoms: [], moods: [], energy: null, mucus: null, temperature: null, temp_disturbed: null, sleep_hours: null,
  weight: null, sex: null, ovulation_test: null, pregnancy_test: null, pill_taken: null, notes: null,
})

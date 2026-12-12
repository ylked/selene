import type { Prediction } from '../api'

/** Circular overview of the current cycle: period days, fertile window and today. */
export function CycleRing({ pred, children }: { pred: Prediction; children: React.ReactNode }) {
  const size = 260
  const r = 110
  const c = size / 2
  const length = Math.max(Math.round(pred.stats.cycle_length), (pred.cycle_day ?? 0) || 1)
  const angle = (day: number) => ((day - 1) / length) * 2 * Math.PI - Math.PI / 2
  const point = (day: number) => [c + r * Math.cos(angle(day)), c + r * Math.sin(angle(day))]

  const arc = (from: number, to: number) => {
    const [x1, y1] = point(from)
    const [x2, y2] = point(to + 0.98)
    const large = to + 0.98 - from > length / 2 ? 1 : 0
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`
  }

  const day = pred.cycle_day ?? 0
  const periodDays = Math.round(pred.stats.period_length)
  let fertile: [number, number] | null = null
  if (pred.fertile_start && pred.fertile_end && pred.last_period_start) {
    const fs = dayOf(pred.last_period_start, pred.fertile_start)
    const fe = dayOf(pred.last_period_start, pred.fertile_end)
    if (fs >= 1 && fe <= length) fertile = [fs, fe]
  }
  const [tx, ty] = point(Math.min(day, length) + 0.5)

  return (
    <div className="ring">
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={c} cy={c} r={r} className="ring-track" />
        {pred.cycle_day !== null && (
          <>
            <path d={arc(1, Math.min(periodDays, length))} className="ring-period" />
            {fertile && <path d={arc(fertile[0], fertile[1])} className="ring-fertile" />}
            <circle cx={tx} cy={ty} r={11} className="ring-today" />
          </>
        )}
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  )
}

function dayOf(start: string, d: string): number {
  return Math.round((Date.parse(d) - Date.parse(start)) / 86_400_000) + 1
}

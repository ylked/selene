import type { Prediction } from '../api'
import { diffDays } from '../dates'

/** Circular overview of the current cycle: period, fertile window, most fertile days and today. */
export function CycleRing({ pred, children }: { pred: Prediction; children: React.ReactNode }) {
  const size = 280
  const r = 122
  const c = size / 2
  const day = pred.cycle_day ?? 0
  const length = Math.max(Math.round(pred.stats.cycle_length), day || 1)
  const angle = (d: number) => ((d - 1) / length) * 2 * Math.PI - Math.PI / 2
  const point = (d: number) => [c + r * Math.cos(angle(d)), c + r * Math.sin(angle(d))]
  // arcs are drawn between day centres, so round caps cover each day exactly
  const arc = (from: number, to: number) => {
    const a = from + 0.5
    const b = to + 0.5
    if (b - a < 0.01) {
      const [x, y] = point(a)
      return `M ${x} ${y} L ${x + 0.01} ${y}`
    }
    const [x1, y1] = point(a)
    const [x2, y2] = point(b)
    const large = b - a > length / 2 ? 1 : 0
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`
  }

  const show = pred.cycle_day !== null && !pred.pregnant
  const periodDays = Math.min(Math.max(1, Math.round(pred.stats.period_length)), length)
  const solidEnd = pred.period_ongoing ? Math.min(day, length) : periodDays
  const within = (d: string | null) => {
    if (!d || !pred.last_period_start) return null
    const n = diffDays(d, pred.last_period_start) + 1
    return n >= 1 && n <= length ? n : null
  }
  const fs = within(pred.fertile_start)
  const fe = within(pred.fertile_end)
  const ps = within(pred.peak_start)
  const pe = within(pred.peak_end)
  const [tx, ty] = point(Math.min(day, length) + 0.5)

  return (
    <div className="ring">
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={c} cy={c} r={r} className="ring-track" />
        {show && (
          <>
            <path d={arc(1, solidEnd)} className="ring-period" />
            {pred.period_ongoing && periodDays > day && <path d={arc(day + 1, periodDays)} className="ring-predicted" />}
            {fs && fe && fe >= fs && <path d={arc(fs, fe)} className="ring-fertile" />}
            {ps && pe && pe >= ps && <path d={arc(ps, pe)} className="ring-peak" />}
            <circle cx={tx} cy={ty} r={12} className="ring-today" />
          </>
        )}
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  )
}

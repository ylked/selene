import { useState } from 'react'

/* Small single-series SVG charts: one hue, no legend, recessive grid, hover/focus read-out and a table view
   next to each chart. Reference ranges are drawn as a quiet band, never as a second series. */

type BarDatum = { label: string; value: number; title: string; muted?: boolean }

export function BarChart({ data, ariaLabel, band, bandLabel }: { data: BarDatum[]; ariaLabel: string; band?: [number, number]; bandLabel?: string }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 320
  const H = 170
  const pad = { l: 26, r: 8, t: 12, b: 22 }
  const hi = Math.max(...data.map((d) => d.value), band?.[1] ?? 0) * 1.08 || 1
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / hi)
  const slot = (W - pad.l - pad.r) / Math.max(data.length, 1)
  const bw = Math.min(22, slot * 0.55)
  const ticks = niceTicks(0, hi, 4)

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        {band && (
          <g>
            <rect className="chart-band" x={pad.l} width={W - pad.l - pad.r} y={y(band[1])} height={y(band[0]) - y(band[1])} rx={4} />
            {bandLabel && <text className="chart-band-label" x={W - pad.r - 4} y={y(band[1]) + 11} textAnchor="end">{bandLabel}</text>}
          </g>
        )}
        {ticks.map((tv) => (
          <g key={tv} className="chart-grid">
            <line x1={pad.l} x2={W - pad.r} y1={y(tv)} y2={y(tv)} />
            <text x={pad.l - 5} y={y(tv)} dy="0.32em" textAnchor="end">{tv}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = pad.l + slot * i + (slot - bw) / 2
          const top = y(d.value)
          const base = y(0)
          const rr = Math.min(4, bw / 2, base - top)
          return (
            <g
              key={i}
              tabIndex={0}
              role="img"
              aria-label={d.title}
              className={`chart-bar${active === i ? ' is-active' : ''}${d.muted ? ' excluded' : ''}`}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <rect x={pad.l + slot * i} y={pad.t} width={slot} height={base - pad.t} fill="transparent" />
              <path d={`M${x},${base} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${base} Z`} />
              <text className="chart-xlabel" x={x + bw / 2} y={H - 6} textAnchor="middle">{d.label}</text>
            </g>
          )
        })}
      </svg>
      <figcaption className="chart-tip" aria-hidden="true">{active !== null ? data[active].title : ' '}</figcaption>
    </figure>
  )
}

type Point = { x: string; value: number; title: string; muted?: boolean }

export function LineChart({ data, marker, markerLabel, ariaLabel, reference, referenceLabel }: {
  data: Point[]; marker?: string | null; markerLabel?: string; ariaLabel: string
  reference?: number | null; referenceLabel?: string
}) {
  const [active, setActive] = useState<number | null>(null)
  const W = 320
  const H = 180
  const pad = { l: 38, r: 10, t: 16, b: 22 }
  const vals = data.map((d) => d.value).concat(reference ?? [])
  const lo = Math.min(...vals) - 0.1
  const hi = Math.max(...vals) + 0.1
  const dates = data.map((d) => Date.parse(d.x))
  const t0 = Math.min(...dates)
  const t1 = Math.max(...dates, t0 + 86_400_000)
  const x = (d: string) => pad.l + ((Date.parse(d) - t0) / (t1 - t0)) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - (v - lo) / (hi - lo))
  const usable = data.filter((d) => !d.muted)
  const path = usable.map((d, i) => `${i ? 'L' : 'M'}${x(d.x).toFixed(1)},${y(d.value).toFixed(1)}`).join(' ')
  const ticks = niceTicks(lo, hi, 4)

  return (
    <figure className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          let best = 0
          data.forEach((d, i) => {
            if (Math.abs(x(d.x) - px) < Math.abs(x(data[best].x) - px)) best = i
          })
          setActive(best)
        }}
        onPointerLeave={() => setActive(null)}
      >
        {ticks.map((tv) => (
          <g key={tv} className="chart-grid">
            <line x1={pad.l} x2={W - pad.r} y1={y(tv)} y2={y(tv)} />
            <text x={pad.l - 5} y={y(tv)} dy="0.32em" textAnchor="end">{tv.toFixed(1)}</text>
          </g>
        ))}
        {reference != null && (
          <g>
            <line className="chart-cover" x1={pad.l} x2={W - pad.r} y1={y(reference)} y2={y(reference)} />
            {referenceLabel && <text className="chart-cover-label" x={pad.l + 4} y={y(reference) - 5}>{referenceLabel}</text>}
          </g>
        )}
        {marker && Date.parse(marker) >= t0 && Date.parse(marker) <= t1 && (
          <g className="chart-marker">
            <line x1={x(marker)} x2={x(marker)} y1={pad.t} y2={H - pad.b} />
            <text x={Math.min(x(marker) + 4, W - 60)} y={pad.t - 4}>{markerLabel}</text>
          </g>
        )}
        {active !== null && (
          <line className="chart-crosshair" x1={x(data[active].x)} x2={x(data[active].x)} y1={pad.t} y2={H - pad.b} />
        )}
        <path d={path} className="chart-line" />
        {data.map((d, i) => (
          <circle
            key={d.x}
            cx={x(d.x)}
            cy={y(d.value)}
            r={active === i ? 5.5 : 4.5}
            className={`chart-dot${d.muted ? ' disturbed' : ''}`}
            tabIndex={0}
            role="img"
            aria-label={d.title}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          />
        ))}
      </svg>
      <figcaption className="chart-tip" aria-hidden="true">
        {active !== null ? data[active].title : ' '}
      </figcaption>
    </figure>
  )
}

/** Horizontal bars for counts, as HTML so labels wrap and stay readable. */
export function CountBars({ items, label }: { items: { key: string; label: string; count: number }[]; label: (n: number) => string }) {
  const max = Math.max(...items.map((i) => i.count), 1)
  return (
    <ul className="count-bars">
      {items.map((i) => (
        <li key={i.key}>
          <span className="count-label">{i.label}</span>
          <span className="count-track" aria-hidden="true">
            <span className="count-fill" style={{ inlineSize: `${(i.count / max) * 100}%` }} />
          </span>
          <span className="count-value">{label(i.count)}</span>
        </li>
      ))}
    </ul>
  )
}

export function niceTicks(lo: number, hi: number, n: number): number[] {
  const span = hi - lo || 1
  const raw = span / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const out: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000)
  return out
}

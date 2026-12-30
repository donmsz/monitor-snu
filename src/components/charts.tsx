import { useState, type ReactNode } from 'react'
import { buildDays, type Day } from '../engine/days'
import type { Param } from '../engine/learn'
import { useWidth } from '../lib/hooks'
import { addDays, at, clock, dur, minuteClock, shortDay } from '../lib/time'
import type { Sleep } from '../types'

type Tip = { x: number; y: number; body: ReactNode } | null

function Frame({ title, note, legend, table, children }: {
  title: string; note?: string; legend?: boolean; table?: { head: string[]; rows: ReactNode[][] }; children: ReactNode
}) {
  return (
    <section className="card grid content-start gap-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {note && <p className="text-sm text-mute">{note}</p>}
      </div>
      {legend && (
        <div className="flex gap-4 text-sm text-mute">
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-night" />Noc</span>
          <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-day" />Dzień</span>
        </div>
      )}
      {children}
      {table && (
        <details>
          <summary className="flex min-h-11 items-center text-sm text-accent">Pokaż tabelę</summary>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm tabular-nums">
              <thead><tr>{table.head.map((h) => <th key={h} className="py-1 pr-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="py-1 pr-3">{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  )
}

function Tooltip({ tip, width }: { tip: Tip; width: number }) {
  if (!tip) return null
  return (
    <div role="status" className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-card px-2.5 py-1.5 text-sm whitespace-nowrap shadow-lg" style={{ left: Math.min(Math.max(tip.x, 85), Math.max(width - 85, 85)), top: tip.y - 6 }}>
      {tip.body}
    </div>
  )
}

/** Prostokąt z zaokrągloną górą, prosty przy osi. */
const cap = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(4, h, w / 2)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

/** Każdy wiersz to doba od 5:00 do 9:00 następnego dnia. */
export function RhythmChart({ sleeps, now, count = 8 }: { sleeps: Sleep[]; now: number; count?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const days = buildDays(sleeps, Infinity).slice(-count)
  const left = 42, top = 20, row = 26
  const from = 5 * 60, to = 33 * 60
  const x = (key: string, ts: number) => left + (Math.min(Math.max((ts - at(key, 0)) / 60_000, from), to) - from) / (to - from) * (width - left)
  const height = top + days.length * row
  return (
    <Frame title="Rytm doby" note="Każdy wiersz to jeden dzień i następująca po nim noc." legend>
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg width={width} height={height} onPointerLeave={() => setTip(null)} role="group" aria-label="Pory snu w kolejnych dniach">
            {[6, 12, 18, 24, 30].map((h) => {
              const gx = left + (h * 60 - from) / (to - from) * (width - left)
              return <g key={h}><line x1={gx} x2={gx} y1={top} y2={height} className="stroke-line" /><text x={gx} y={12} textAnchor="middle" className="fill-mute text-xs">{h % 24}:00</text></g>
            })}
            {days.map((d, i) => {
              const items = sleeps.filter((s) => s.start >= at(d.key, 240) && s.start < at(addDays(d.key, 1), 240))
              return (
                <g key={d.key}>
                  <text x={0} y={top + i * row + 17} className="fill-mute text-xs">{shortDay(d.key)}</text>
                  {items.map((s) => {
                    const x0 = x(d.key, s.start)
                    const w = Math.max(3, x(d.key, s.end ?? now) - x0)
                    const y = top + i * row
                    const text = `${s.kind === 'nap' ? 'Drzemka' : 'Noc'} ${clock(s.start)}–${s.end ? clock(s.end) : 'trwa'}`
                    const show = () => setTip({ x: x0 + w / 2, y, body: <><b>{dur(((s.end ?? now) - s.start) / 60_000)}</b> {text}</> })
                    return (
                      <g key={s.id} tabIndex={0} role="img" aria-label={text} onPointerEnter={show} onPointerDown={show} onFocus={show} onBlur={() => setTip(null)} className="hover:opacity-80">
                        <rect x={x0 - 2} y={y} width={w + 4} height={row} fill="transparent" />
                        <rect x={x0} y={y + 5} width={w} height={16} rx={4} className={s.kind === 'nap' ? 'fill-day' : 'fill-night'} />
                        {s.wakings.map((p) => <rect key={p.id} x={x(d.key, p.start)} y={y + 5} width={Math.max(2, x(d.key, p.end ?? now) - x(d.key, p.start))} height={16} className="fill-card" />)}
                      </g>
                    )
                  })}
                </g>
              )
            })}
          </svg>
        )}
        <Tooltip tip={tip} width={width} />
      </div>
    </Frame>
  )
}

export function TotalsChart({ days }: { days: Day[] }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<Tip>(null)
  const left = 34, top = 8, plot = 176, height = top + plot + 22
  const max = 20
  const y = (min: number) => top + plot - (min / 60 / max) * plot
  const band = days.length ? (width - left) / days.length : 0
  const bar = Math.min(24, band * 0.65)
  const every = Math.max(1, Math.ceil(40 / Math.max(band, 1)))
  return (
    <Frame
      title="Sen w dzień i w nocy" note="Tylko pełne doby." legend
      table={{ head: ['Dzień', 'W dzień', 'W nocy', 'Razem', 'Drzemki', 'Pobudki'], rows: [...days].reverse().map((d) => [shortDay(d.key), dur(d.daySleep), dur(d.nightSleep!), dur(d.daySleep + d.nightSleep!), d.naps.length, d.wakings]) }}
    >
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg width={width} height={height} onPointerLeave={() => setTip(null)} role="group" aria-label="Godziny snu w kolejnych dobach">
            {[0, 5, 10, 15, 20].map((h) => (
              <g key={h}><line x1={left} x2={width} y1={y(h * 60)} y2={y(h * 60)} className="stroke-line" /><text x={left - 6} y={y(h * 60) + 4} textAnchor="end" className="fill-mute text-xs tabular-nums">{h} h</text></g>
            ))}
            {days.map((d, i) => {
              const x0 = left + band * i + (band - bar) / 2
              const night = d.nightSleep!
              const yn = y(night), yt = y(night + d.daySleep)
              const show = () => setTip({ x: x0 + bar / 2, y: yt, body: <><b>{dur(night + d.daySleep)}</b> razem, {shortDay(d.key)}<br />noc {dur(night)}, dzień {dur(d.daySleep)}</> })
              return (
                <g key={d.key} tabIndex={0} role="img" aria-label={`${shortDay(d.key)}: noc ${dur(night)}, dzień ${dur(d.daySleep)}`} onPointerEnter={show} onPointerDown={show} onFocus={show} onBlur={() => setTip(null)} className="hover:opacity-80">
                  <rect x={left + band * i} y={top} width={band} height={plot} fill="transparent" />
                  <rect x={x0} y={yn} width={bar} height={top + plot - yn} className="fill-night" />
                  <path d={cap(x0, yt, bar, Math.max(0, yn - yt - 2))} className="fill-day" />
                  {(days.length - 1 - i) % every === 0 && <text x={x0 + bar / 2} y={height - 5} textAnchor="middle" className="fill-mute text-xs">{shortDay(d.key)}</text>}
                </g>
              )
            })}
          </svg>
        )}
        <Tooltip tip={tip} width={width} />
      </div>
    </Frame>
  )
}

export function WindowsChart({ rows }: { rows: { label: string; p: Param }[] }) {
  const max = Math.max(...rows.map((r) => Math.max(r.p.value, r.p.base, r.p.own ?? 0))) * 1.05
  const pct = (v: number) => `${(v / max) * 100}%`
  return (
    <Frame
      title="Okna czuwania" note="Pasek to wartość używana w podpowiedziach, kreska to profil bazowy."
      table={{ head: ['Okno', 'Używane', 'Profil', 'Średnia dziecka', 'Pomiary'], rows: rows.map(({ label, p }) => [label, dur(p.value), dur(p.base), p.own === null ? 'brak' : dur(p.own), p.n]) }}
    >
      <ul className="grid gap-3">
        {rows.map(({ label, p }) => (
          <li key={label} className="grid gap-1">
            <span className="flex justify-between text-sm"><span>{label}</span><b className="font-semibold tabular-nums">{dur(p.value)}</b></span>
            <span className="relative block h-4" aria-hidden>
              <span className="absolute inset-y-0 left-0 rounded-r bg-accent" style={{ width: pct(p.value) }} />
              <span className="absolute -inset-y-1 w-1 -translate-x-1/2 border-x border-card bg-ink" style={{ left: pct(p.base) }} />
            </span>
          </li>
        ))}
      </ul>
    </Frame>
  )
}

export function LearningChart({ title, points, base, format, control }: {
  title: string; points: { key: string; value: number }[]; base: number; format: 'dur' | 'clock' | 'count'; control: ReactNode
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const fmt = (v: number) => (format === 'dur' ? dur(v) : format === 'clock' ? minuteClock(v) : v.toFixed(1).replace('.', ','))
  const left = 18, right = 18, top = 26, plot = 130, height = top + plot + 24
  const values = [...points.map((p) => p.value), base]
  const lo0 = Math.min(...values), hi0 = Math.max(...values)
  const padY = Math.max((hi0 - lo0) * 0.2, format === 'count' ? 0.2 : 5)
  const lo = lo0 - padY, hi = hi0 + padY
  const x = (i: number) => left + (points.length > 1 ? i / (points.length - 1) : 0.5) * (width - left - right)
  const y = (v: number) => top + plot - ((v - lo) / (hi - lo)) * plot
  const last = points.length - 1
  const i = hover ?? last
  const p = points[i]
  const every = Math.max(1, Math.ceil((points.length * 44) / Math.max(width, 1)))
  return (
    <Frame title={title} note="Wartość używana w podpowiedziach na koniec każdego dnia." table={{ head: ['Dzień', 'Wartość'], rows: [...points].reverse().map((q) => [shortDay(q.key), fmt(q.value)]) }}>
      {control}
      <div ref={ref} className="relative">
        {width > 0 && p && (
          <svg
            width={width} height={height} tabIndex={0} role="img" aria-label={`Ostatnia wartość ${fmt(points[last]!.value)}, profil bazowy ${fmt(base)}`} className="touch-pan-y"
            onPointerMove={(e) => {
              const px = e.clientX - e.currentTarget.getBoundingClientRect().left
              setHover(Math.min(last, Math.max(0, Math.round(((px - left) / (width - left - right)) * last))))
            }}
            onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
              if (step) { e.preventDefault(); setHover(Math.min(last, Math.max(0, i + step))) }
            }}
          >
            <line x1={0} x2={width} y1={top + plot} y2={top + plot} className="stroke-line" />
            <line x1={0} x2={width} y1={y(base)} y2={y(base)} className="stroke-mute" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={0} y={y(base) + (points[0]!.value > base ? 15 : -6)} className="fill-mute text-xs">Profil {fmt(base)}</text>
            {hover !== null && <line x1={x(i)} x2={x(i)} y1={top} y2={top + plot} className="stroke-mute" />}
            <polyline points={points.map((q, j) => `${x(j)},${y(q.value)}`).join(' ')} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(i)} cy={y(p.value)} r={5} className="fill-accent stroke-card" strokeWidth={2} />
            <text x={Math.min(Math.max(x(i), 75), width - 75)} y={14} textAnchor="middle" className="fill-ink text-sm font-semibold">{fmt(p.value)}, {shortDay(p.key)}</text>
            {points.map((q, j) => (last - j) % every === 0 && <text key={q.key} x={x(j)} y={height - 5} textAnchor="middle" className="fill-mute text-xs">{shortDay(q.key)}</text>)}
          </svg>
        )}
      </div>
    </Frame>
  )
}

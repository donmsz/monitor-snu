import { addDays, at, dateKey, daysBetween, HOUR, MIN, minuteOfDay } from '../lib/time'
import type { Base, Sleep } from '../types'
import { buildDays, type Day, type Slot } from './days'

/** Po tylu dniach obserwacja waży o połowę mniej. */
const HALF_LIFE = 5
/** Siła profilu bazowego, liczona w dniach obserwacji. Maleje, gdy przybywa danych. */
const PRIOR_DAYS = 3.5
const HISTORY_DAYS = 28
export const BASE_NIGHT_AWAKE = 30

export interface Param {
  /** Wartość używana w podpowiedziach: mieszanka profilu i danych. */
  value: number
  base: number
  /** Średnia ważona z samych danych dziecka. */
  own: number | null
  /** Udział danych dziecka w wartości, 0-1. */
  trust: number
  n: number
}

export interface Trend {
  id: 'naps-down' | 'naps-up' | 'shorter' | 'longer'
  text: string
}

export interface Learned {
  base: Base
  windows: Param[]
  bedWindow: Param
  /** Okno o danym numerze, także takim, którego dziecko jeszcze nie miało. */
  window(slot: Slot): Param
  napLength: Param
  naps: Param
  daySleep: Param
  nightSleep: Param
  nightAwake: Param
  /** Minuta doby; po północy powyżej 1440. */
  bedtime: Param
  morning: Param
  /** Ogólne zaufanie do danych dziecka, 0-1. */
  trust: number
  completeDays: number
  trends: Trend[]
  days: Day[]
}

interface Sample {
  value: number
  weight: number
}

/** Średnia ważona ściągana do profilu: im więcej świeżych danych, tym słabiej. */
export function blend(samples: Sample[], base: number): Param {
  const w = samples.reduce((s, x) => s + x.weight, 0)
  if (w <= 0) return { value: base, base, own: null, trust: 0, n: 0 }
  const own = samples.reduce((s, x) => s + x.value * x.weight, 0) / w
  const prior = PRIOR_DAYS / (1 + w / 5)
  const trust = w / (w + prior)
  return { value: base + (own - base) * trust, base, own, trust, n: samples.length }
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi)
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const evening = (ts: number) => {
  const m = minuteOfDay(ts)
  return m < 720 ? m + 1440 : m
}

export const maxWindow = (base: Base) => Math.max(base.midWindow, base.lastWindow) * 2.2

export function learn(sleeps: Sleep[], base: Base, now: number, learnFrom: number | null = null): Learned {
  const today = dateKey(now - 4 * HOUR)
  const from = Math.max(learnFrom ?? 0, at(addDays(today, -HISTORY_DAYS), 0))
  const days = buildDays(sleeps.filter((s) => s.start >= from && s.end !== null && s.end <= now), maxWindow(base))
  const weight = (d: Day) => 0.5 ** (Math.max(0, daysBetween(d.key, today)) / HALF_LIFE)
  // Pojedynczy skrajny pomiar nie powinien przestawić planu, więc jest przycinany.
  const collect = (base_: number, pick: (d: Day) => number[]) =>
    blend(
      days.flatMap((d) => {
        const values = pick(d)
        return values.map((v) => ({ value: clamp(v, base_ * 0.45, base_ * 1.9), weight: weight(d) / values.length }))
      }),
      base_,
    )

  const slotBase = (slot: Slot) => (slot === 'bed' ? base.lastWindow : slot === 0 ? base.firstWindow : base.midWindow)
  const slotParam = (slot: Slot) =>
    collect(slotBase(slot), (d) => d.windows.filter((w) => w.slot === slot).map((w) => w.minutes))
  const count = Math.max(0, ...days.flatMap((d) => d.windows.map((w) => (w.slot === 'bed' ? 0 : w.slot + 1))))
  const windows = Array.from({ length: count }, (_, i) => slotParam(i))
  const bedWindow = slotParam('bed')
  const known = [...windows, bedWindow].filter((p) => p.n > 0)
  const ratio = known.length ? mean(known.map((p) => p.value / p.base)) : 1

  const complete = days.filter((d) => d.complete)
  const total = (base_: number, pick: (d: Day) => number) => collect(base_, (d) => (d.complete ? [pick(d)] : []))
  const daySleep = total(base.daySleep, (d) => d.daySleep)
  const morningBase = base.bedtime + base.nightSleep + BASE_NIGHT_AWAKE - 1440

  return {
    base, windows, bedWindow, daySleep, days,
    window(slot) {
      const p = slot === 'bed' ? bedWindow : windows[slot]
      if (p?.n) return p
      const b = slotBase(slot)
      return { value: b * ratio, base: b, own: null, trust: 0, n: 0 }
    },
    napLength: collect(base.daySleep / base.naps, (d) => d.naps.map((n) => (n.end! - n.start) / MIN)),
    naps: total(base.naps, (d) => d.naps.length),
    nightSleep: collect(base.nightSleep, (d) => (d.nightSleep === null ? [] : [d.nightSleep])),
    nightAwake: blend(
      days.flatMap((d) => (d.nightSleep === null ? [] : [{ value: Math.min(d.nightAwake, 180), weight: weight(d) }])),
      BASE_NIGHT_AWAKE,
    ),
    bedtime: blend(days.flatMap((d) => (d.bedtime === null ? [] : [{ value: evening(d.bedtime), weight: weight(d) }])), base.bedtime),
    morning: blend(days.flatMap((d) => (d.wake === null ? [] : [{ value: minuteOfDay(d.wake), weight: weight(d) }])), morningBase),
    trust: daySleep.trust,
    completeDays: complete.length,
    trends: findTrends(complete),
  }
}

/** Porównuje ostatnie 3 pełne doby z wcześniejszymi (3-7). */
export function findTrends(complete: Day[]): Trend[] {
  const recent = complete.slice(-3)
  const before = complete.slice(-10, -3)
  if (before.length < 3) return []
  const out: Trend[] = []
  const f = (x: number) => x.toFixed(1).replace('.', ',')

  const n1 = mean(before.map((d) => d.naps.length))
  const n2 = mean(recent.map((d) => d.naps.length))
  if (n1 - n2 >= 0.6)
    out.push({
      id: 'naps-down',
      text: `Drzemek ubywa: średnio ${f(n2)} dziennie w ostatnich 3 dobach, wcześniej ${f(n1)}. To może być przejście na ${Math.round(n2)} ${Math.round(n2) === 1 ? 'drzemkę' : 'drzemki'}, więc okna czuwania mogą się wydłużać.`,
    })
  else if (n2 - n1 >= 0.6)
    out.push({ id: 'naps-up', text: `Drzemek przybywa: średnio ${f(n2)} dziennie w ostatnich 3 dobach, wcześniej ${f(n1)}.` })

  const avg = (ds: Day[]) => mean(ds.flatMap((d) => d.naps.map((n) => (n.end! - n.start) / MIN)))
  const l1 = avg(before)
  const l2 = avg(recent)
  if (Math.abs(l2 / l1 - 1) >= 0.15)
    out.push({
      id: l2 < l1 ? 'shorter' : 'longer',
      text: `Drzemki są ${l2 < l1 ? 'krótsze' : 'dłuższe'}: średnio ${Math.round(l2)} min, wcześniej ${Math.round(l1)} min.`,
    })
  return out
}

/** Stan wiedzy modelu na koniec każdego z ostatnich dni, do wykresu nauki. */
export function learningHistory(sleeps: Sleep[], base: Base, now: number, learnFrom: number | null, count = 14) {
  const today = dateKey(now - 4 * HOUR)
  const first = sleeps.reduce((m, s) => Math.min(m, s.start), Infinity)
  return Array.from({ length: count }, (_, i) => addDays(today, i - count + 1))
    .map((key) => ({ key, end: Math.min(now, at(addDays(key, 1), 12 * 60 - 1)) }))
    .filter(({ end }) => end > first)
    .map(({ key, end }) => ({ key, learned: learn(sleeps, base, end, learnFrom) }))
}

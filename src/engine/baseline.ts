import { dateKey, daysBetween } from '../lib/time'
import type { Base, Settings } from '../types'

export const DEFAULT_WEEKS = 17

/**
 * Orientacyjne wartości według wieku. Suma snu mieści się w zaleceniu AASM (12-16 h od 4. miesiąca);
 * okna czuwania pochodzą z poradników, nie z badań, dlatego dane dziecka szybko je wypierają.
 * Każdy wiersz domyka dobę: czuwanie + drzemki + noc (z ok. 30 min pobudek) = 24 h.
 */
const TABLE: [weeks: number, Omit<Base, 'bedtime'> & { bedtime: number }][] = [
  [8, { firstWindow: 80, midWindow: 90, lastWindow: 105, naps: 5, daySleep: 330, nightSleep: 545, bedtime: 1200 }],
  [13, { firstWindow: 80, midWindow: 95, lastWindow: 110, naps: 4.5, daySleep: 280, nightSleep: 585, bedtime: 1185 }],
  [17, { firstWindow: 90, midWindow: 110, lastWindow: 120, naps: 4, daySleep: 240, nightSleep: 630, bedtime: 1170 }],
  [26, { firstWindow: 120, midWindow: 140, lastWindow: 160, naps: 3, daySleep: 200, nightSleep: 650, bedtime: 1170 }],
  [39, { firstWindow: 170, midWindow: 200, lastWindow: 230, naps: 2, daySleep: 165, nightSleep: 650, bedtime: 1170 }],
  [52, { firstWindow: 180, midWindow: 210, lastWindow: 235, naps: 2, daySleep: 145, nightSleep: 650, bedtime: 1170 }],
]

export function ageWeeks(settings: Settings, now: number): number {
  return settings.birthDate ? Math.max(0, daysBetween(settings.birthDate, dateKey(now)) / 7) : DEFAULT_WEEKS
}

export function baseForAge(weeks: number): Base {
  const w = Math.min(Math.max(weeks, TABLE[0]![0]), TABLE.at(-1)![0])
  const i = Math.max(1, TABLE.findIndex(([x]) => x >= w))
  const [w0, a] = TABLE[i - 1]!
  const [w1, b] = TABLE[i]!
  const f = (w - w0) / (w1 - w0)
  const mix = (k: keyof Base) => a[k] + (b[k] - a[k]) * f
  const r = (k: keyof Base) => Math.round(mix(k) / 5) * 5
  return {
    firstWindow: r('firstWindow'), midWindow: r('midWindow'), lastWindow: r('lastWindow'),
    naps: Math.round(mix('naps') * 2) / 2,
    daySleep: r('daySleep'), nightSleep: r('nightSleep'), bedtime: r('bedtime'),
  }
}

export const resolveBase = (settings: Settings, now: number): Base => ({
  ...baseForAge(ageWeeks(settings, now)),
  ...settings.base,
})

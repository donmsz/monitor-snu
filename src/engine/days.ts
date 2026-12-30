import { addDays, dateKey, HOUR, MIN } from '../lib/time'
import type { Sleep } from '../types'

/** Numer okna czuwania w ciągu dnia (0 = przed pierwszą drzemką) albo okno przed nocą. */
export type Slot = number | 'bed'

export interface Day {
  key: string
  /** Koniec poprzedniej nocy. */
  wake: number | null
  naps: Sleep[]
  windows: { slot: Slot; minutes: number }[]
  daySleep: number
  bedtime: number | null
  nightEnd: number | null
  nightSleep: number | null
  nightAwake: number
  wakings: number
  /** Podejrzanie długa przerwa: pewnie brakuje wpisu, więc sumy tej doby nie uczą modelu. */
  gap: boolean
  /** Doba od pobudki do pobudki, bez luk. */
  complete: boolean
}

/** Drzemka przed 4 rano należy jeszcze do poprzedniego dnia, a noc zaczęta po północy do poprzedniego wieczoru. */
export const dayOf = (s: Pick<Sleep, 'kind' | 'start'>) => dateKey(s.start - (s.kind === 'nap' ? 4 : 12) * HOUR)

export const wakingMinutes = (s: Sleep, now = Infinity) =>
  s.wakings.reduce((sum, w) => sum + (Math.min(w.end ?? now, now) - w.start) / MIN, 0)

export const sleptMinutes = (s: Sleep, now: number) =>
  Math.max(0, ((s.end ?? now) - s.start) / MIN - wakingMinutes(s, s.end ?? now))

export const byStart = (a: Sleep, b: Sleep) => a.start - b.start

/** Składa wpisy w doby, rosnąco. Bierze pod uwagę tylko zakończone sny. */
export function buildDays(sleeps: Sleep[], maxWindow: number): Day[] {
  const naps = new Map<string, Sleep[]>()
  const nights = new Map<string, Sleep[]>()
  for (const s of [...sleeps].sort(byStart)) {
    const map = s.kind === 'nap' ? naps : nights
    const key = dayOf(s)
    map.set(key, [...(map.get(key) ?? []), s])
  }
  const keys = [...new Set([...naps.keys(), ...nights.keys()])].sort()

  return keys.map((key): Day => {
    const dayNaps = (naps.get(key) ?? []).filter((n) => n.end !== null)
    const night = nights.get(key) ?? []
    const wake = nights.get(addDays(key, -1))?.at(-1)?.end ?? null
    const bedtime = night[0]?.start ?? null
    const nightEnd = night.at(-1)?.end ?? null

    const windows: Day['windows'] = []
    let gap = false
    let prev = wake
    const add = (slot: Slot, start: number) => {
      if (prev !== null) {
        const minutes = (start - prev) / MIN
        if (minutes > maxWindow) gap = true
        else if (minutes >= 15) windows.push({ slot, minutes })
      }
    }
    dayNaps.forEach((n, i) => {
      // Bez porannej pobudki nie wiadomo, która to drzemka.
      if (wake !== null) add(i, n.start)
      prev = n.end
    })
    if (bedtime !== null) add('bed', bedtime)

    const span = bedtime !== null && nightEnd !== null ? (nightEnd - bedtime) / MIN : null
    // Noc zapisana w kilku częściach: przerwy między nimi to też czuwanie.
    const slept = night.reduce((sum, s) => sum + sleptMinutes(s, s.end ?? s.start), 0)
    return {
      key, wake, naps: dayNaps, windows, bedtime, nightEnd, gap,
      daySleep: dayNaps.reduce((sum, n) => sum + (n.end! - n.start) / MIN, 0),
      nightSleep: span === null ? null : slept,
      nightAwake: span === null ? 0 : span - slept,
      wakings: night.reduce((sum, s) => sum + s.wakings.length, 0) + Math.max(0, night.length - 1),
      complete: wake !== null && nightEnd !== null && dayNaps.length > 0 && !gap,
    }
  })
}

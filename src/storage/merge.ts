import { problem } from '../lib/actions'
import { clock } from '../lib/time'
import type { AppState, Settings, Sleep } from '../types'

export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Zmieniła tylko jedna strona: bierzemy zmianę. Zmieniły obie: wygrywa to urządzenie, bo zapisuje później. */
const pick = <T>(base: T, mine: T, theirs: T): T => (same(mine, base) ? theirs : mine)

/**
 * Łączy zmiany z dwóch urządzeń względem ostatniej wspólnej wersji.
 * Wynik zawsze przechodzi walidację; pominięte wpisy są opisane w `skipped`.
 */
export function merge(base: AppState, mine: AppState, theirs: AppState): { state: AppState; skipped: string[] } {
  const index = (s: AppState) => new Map(s.sleeps.map((x) => [x.id, x]))
  const [b, m, t] = [index(base), index(mine), index(theirs)]
  const ids = [...new Set([...t.keys(), ...m.keys()])]
  const merged = ids.flatMap((id) => pick(b.get(id), m.get(id), t.get(id)) ?? [])

  // Najpierw wpisy z serwera, potem własne, żeby przy kolizji został ten już zapisany.
  const onServer = (s: Sleep) => same(s, t.get(s.id))
  const queue = [...merged.filter(onServer), ...merged.filter((s) => !onServer(s))]
  const sleeps: Sleep[] = []
  const skipped: string[] = []
  for (const s of queue) {
    if (!problem(s, sleeps, Infinity)) {
      sleeps.push(s)
      continue
    }
    // Oba telefony zapisały ten sam sen, ale tylko jeden zna godzinę pobudki.
    const twin = sleeps.find((x) => x.kind === s.kind && Math.abs(x.start - s.start) < 30 * 60_000)
    if (twin && twin.end === null && s.end !== null) {
      const others = sleeps.filter((x) => x !== twin)
      const closed = { ...twin, end: s.end, wakings: s.wakings.length ? s.wakings : twin.wakings.filter((w) => w.end !== null) }
      if (!problem(closed, others, Infinity)) {
        sleeps.splice(sleeps.indexOf(twin), 1, closed)
        continue
      }
    }
    // Własna zmiana koliduje: wracamy do wersji z serwera, jeśli jest i pasuje.
    const original = t.get(s.id)
    if (original && !problem(original, sleeps, Infinity)) sleeps.push(original)
    if (!twin) skipped.push(`${clock(s.start)}–${s.end === null ? 'trwa' : clock(s.end)}`)
  }

  const field = <K extends keyof Settings>(k: K) => pick(base.settings[k], mine.settings[k], theirs.settings[k])
  return {
    state: {
      version: 1, demo: false,
      settings: { birthDate: field('birthDate'), learnFrom: field('learnFrom'), base: field('base'), maxNap: field('maxNap'), configured: mine.settings.configured || theirs.settings.configured },
      sleeps: sleeps.sort((x, y) => x.start - y.start),
    },
    skipped,
  }
}

import { problem, uid } from '../lib/actions'
import { isDate } from '../lib/time'
import type { AppState, Base, Sleep, Waking } from '../types'

export const BASE_LIMITS: Record<keyof Base, [number, number]> = {
  firstWindow: [30, 360], midWindow: [30, 360], lastWindow: [30, 420],
  naps: [1, 7], daySleep: [30, 480], nightSleep: [300, 840], bedtime: [1020, 1380],
}

export const MAX_NAP_LIMITS: [number, number] = [45, 180]

export const emptyState = (): AppState => ({
  version: 1, demo: false, settings: { birthDate: null, base: {}, learnFrom: null, maxNap: 120, configured: false }, sleeps: [],
})

type Obj = Record<string, unknown>
const obj = (v: unknown, what: string): Obj => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(`Nieprawidłowe dane: ${what}.`)
  return v as Obj
}
const list = (v: unknown, what: string): unknown[] => {
  if (!Array.isArray(v)) throw new Error(`Nieprawidłowe dane: ${what}.`)
  return v
}
const time = (v: unknown, what: string): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 8.64e15) throw new Error(`Nieprawidłowe dane: ${what}.`)
  return v
}
const id = (v: unknown) => (typeof v === 'string' && v ? v : uid())

/** Sprawdza dane z importu lub pamięci. Rzuca błąd z opisem po polsku. */
export function parseState(v: unknown): AppState {
  const s = obj(v, 'plik nie zawiera kopii dziennika')
  if (s.version !== 1 || !Array.isArray(s.sleeps)) throw new Error('To nie jest kopia z aplikacji Rytm Snu albo ma nieobsługiwaną wersję.')
  const set = obj(s.settings ?? {}, 'ustawienia')
  const base = obj(set.base ?? {}, 'profil bazowy')
  const sleeps = s.sleeps
    .map((x): Sleep => {
      const o = obj(x, 'wpis')
      const kind = o.kind === 'night' ? 'night' : 'nap'
      return {
        id: id(o.id), kind,
        start: time(o.start, 'godzina zaśnięcia'),
        end: o.end === null ? null : time(o.end, 'godzina pobudki'),
        note: typeof o.note === 'string' ? o.note.slice(0, 500) : '',
        wakings: kind === 'nap' ? [] : list(o.wakings ?? [], 'nocne pobudki').map((y): Waking => {
          const w = obj(y, 'nocna pobudka')
          return {
            id: id(w.id), start: time(w.start, 'nocna pobudka'),
            end: w.end === null ? null : time(w.end, 'nocna pobudka'), feeding: w.feeding === true,
          }
        }),
      }
    })
    .sort((a, b) => a.start - b.start)
  sleeps.forEach((x, i) => {
    // Sąsiedzi wystarczą, bo lista jest posortowana. Zegar innego telefonu może się różnić, więc przyszłości nie sprawdzamy.
    const error = problem(x, sleeps.slice(Math.max(0, i - 1), i + 2), Infinity)
    if (error) throw new Error(`Wpis nr ${i + 1}: ${error}`)
  })
  return {
    version: 1,
    demo: s.demo === true,
    settings: {
      birthDate: isDate(set.birthDate) ? set.birthDate : null,
      learnFrom: typeof set.learnFrom === 'number' ? set.learnFrom : null,
      maxNap: typeof set.maxNap === 'number' && set.maxNap >= MAX_NAP_LIMITS[0] && set.maxNap <= MAX_NAP_LIMITS[1] ? set.maxNap : 120,
      // Dane sprzed ekranu startowego są już skonfigurowane.
      configured: set.configured !== false,
      base: Object.fromEntries(
        Object.entries(BASE_LIMITS).flatMap(([k, [lo, hi]]) => {
          const n = base[k]
          return typeof n === 'number' && n >= lo && n <= hi ? [[k, n]] : []
        }),
      ),
    },
    sleeps,
  }
}

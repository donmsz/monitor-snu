import { byStart } from '../engine/days'
import type { Sleep, Waking } from '../types'
import { clock, HOUR } from './time'

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

/** Sprawdza wpis względem reszty dziennika. Zwraca opis błędu albo null. */
export function problem(s: Sleep, others: Sleep[], now: number): string | null {
  const end = s.end ?? Infinity
  if (s.start > now) return 'Zaśnięcie nie może być w przyszłości.'
  if (s.end !== null && s.end > now) return 'Pobudka nie może być w przyszłości.'
  if (end <= s.start) return 'Pobudka musi być później niż zaśnięcie.'
  if (s.end !== null && s.end - s.start > (s.kind === 'nap' ? 6 : 18) * HOUR)
    return s.kind === 'nap' ? 'Drzemka dłuższa niż 6 h? Sprawdź godziny albo zmień rodzaj na noc.' : 'Noc dłuższa niż 18 h? Sprawdź datę i godziny.'
  for (const o of others) {
    if (o.id === s.id) continue
    if (s.end === null && o.start >= s.start) return 'Trwać może tylko najnowszy sen. Podaj godzinę pobudki.'
    if (s.start < (o.end ?? Infinity) && end > o.start)
      return o.end === null
        ? `Ten czas nakłada się na sen, który trwa od ${clock(o.start)}.`
        : `Ten czas nakłada się na sen ${clock(o.start)}–${clock(o.end)}.`
  }
  let prev = s.start
  for (const [i, w] of s.wakings.entries()) {
    if (w.end === null && (s.end !== null || i < s.wakings.length - 1)) return 'Podaj koniec każdej nocnej pobudki.'
    if (w.start < prev || (w.end !== null && w.end <= w.start) || (w.end ?? w.start) > Math.min(end, now))
      return `Nocna pobudka o ${clock(w.start)} musi mieścić się w czasie nocy i nie nakładać na inną.`
    prev = w.end ?? prev
  }
  return null
}

export function putSleep(sleeps: Sleep[], s: Sleep, now: number): Sleep[] {
  const clean = { ...s, wakings: s.kind === 'nap' ? [] : [...s.wakings].sort((a, b) => a.start - b.start) }
  const error = problem(clean, sleeps, now)
  if (error) throw new Error(error)
  return [...sleeps.filter((x) => x.id !== s.id), clean].sort(byStart)
}

const open = (sleeps: Sleep[]) => {
  const s = sleeps.find((x) => x.end === null)
  if (!s) throw new Error('Żaden sen teraz nie trwa.')
  return s
}

export const startSleep = (sleeps: Sleep[], kind: Sleep['kind'], at: number, now: number) =>
  putSleep(sleeps, { id: uid(), kind, start: at, end: null, note: '', wakings: [] }, now)

export function endSleep(sleeps: Sleep[], at: number, now: number): Sleep[] {
  const s = open(sleeps)
  const waking = s.wakings.find((w) => w.end === null)
  // Dziecko już nie zasnęło po ostatniej pobudce, więc to ona była poranna.
  const end = waking ? Math.min(at, waking.start) : at
  const wakings = s.wakings.filter((w): w is Waking & { end: number } => w.end !== null && w.end <= end)
  return putSleep(sleeps, { ...s, end, wakings }, now)
}

export function startWaking(sleeps: Sleep[], at: number, feeding: boolean, now: number): Sleep[] {
  const s = open(sleeps)
  if (s.kind !== 'night') throw new Error('Pobudki zapisuje się tylko w nocy.')
  return putSleep(sleeps, { ...s, wakings: [...s.wakings, { id: uid(), start: at, end: null, feeding }] }, now)
}

export function endWaking(sleeps: Sleep[], at: number, now: number): Sleep[] {
  const s = open(sleeps)
  return putSleep(sleeps, { ...s, wakings: s.wakings.map((w) => (w.end === null ? { ...w, end: at } : w)) }, now)
}

export function changeKind(sleeps: Sleep[], id: string, kind: Sleep['kind'], now: number): Sleep[] {
  const s = sleeps.find((x) => x.id === id)
  return s ? putSleep(sleeps, { ...s, kind }, now) : sleeps
}

export const MIN = 60_000
export const HOUR = 60 * MIN

const pad = (n: number) => String(n).padStart(2, '0')

/** Lokalna data RRRR-MM-DD. */
export function dateKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** Chwila o danej minucie doby. Minuty mogą wyjść poza dobę; zmiana czasu jest uwzględniona. */
export function at(key: string, minute: number): number {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y!, m! - 1, d!, 0, Math.round(minute)).getTime()
}
export const addDays = (key: string, n: number) => dateKey(at(key, n * 1440 + 720))
export const daysBetween = (a: string, b: string) => Math.round((at(b, 720) - at(a, 720)) / (24 * HOUR))
export const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && dateKey(at(v, 720)) === v

export function minuteOfDay(ts: number): number {
  const d = new Date(ts)
  return d.getHours() * 60 + d.getMinutes()
}
export const clock = (ts: number) => minuteClock(minuteOfDay(ts))
export function minuteClock(m: number): string {
  const x = ((Math.round(m) % 1440) + 1440) % 1440
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`
}
/** Prognozy pokazujemy z dokładnością do 5 minut, bo większej nie mają. */
export const about = (ts: number) => clock(Math.round(ts / (5 * MIN)) * 5 * MIN)
export const round5 = (m: number) => Math.round(m / 5) * 5

export function dur(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const h = Math.floor(m / 60)
  if (!h) return `${m} min`
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
}

/** Wartość pola datetime-local. */
export const toInput = (ts: number) => `${dateKey(ts)}T${clock(ts)}`
export function fromInput(v: string): number | null {
  const ts = v ? new Date(v).getTime() : NaN
  return Number.isNaN(ts) ? null : ts
}

const dayFmt = new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
const shortFmt = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'numeric' })
export const dayName = (key: string) => dayFmt.format(at(key, 720))
export const shortDay = (key: string) => shortFmt.format(at(key, 720))

/** plural(2, 'drzemka', 'drzemki', 'drzemek') */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one
  const d = n % 10
  const h = n % 100
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many
}

import type { AppState, Sleep } from '../types'
import { addDays, at, dateKey, HOUR } from './time'

/** [pobudka, [początek drzemki, długość]..., zaśnięcie na noc, nocne pobudki [ile min po zaśnięciu, długość]] */
type DemoDay = { naps: [string, number][]; bed: string; wakings: [number, number][]; end: string; notes?: Record<number, string> }

const DAYS: DemoDay[] = [
  { naps: [['08:05', 45], ['10:40', 70], ['13:45', 50], ['16:25', 35]], bed: '19:05', wakings: [[245, 20], [455, 15]], end: '06:25' },
  { naps: [['08:00', 40], ['10:25', 85], ['13:40', 45], ['16:20', 40]], bed: '19:10', wakings: [[230, 25], [440, 20]], end: '06:35', notes: { 3: 'krótka drzemka w wózku' } },
  { naps: [['08:15', 50], ['10:55', 65], ['13:55', 55], ['16:45', 30]], bed: '19:20', wakings: [[260, 20]], end: '06:30' },
  { naps: [['08:10', 35], ['10:20', 80], ['13:35', 60], ['16:35', 35]], bed: '19:15', wakings: [[180, 15], [330, 20], [500, 15]], end: '06:40', notes: { 0: 'marudzenie przed snem' } },
  { naps: [['08:25', 60], ['11:20', 85], ['14:50', 70]], bed: '18:50', wakings: [[270, 20]], end: '06:25' },
  { naps: [['08:15', 45], ['10:50', 75], ['14:00', 50], ['16:50', 30]], bed: '19:25', wakings: [[250, 25], [470, 15]], end: '06:35' },
  { naps: [['08:25', 65], ['11:30', 80], ['14:55', 65]], bed: '18:55', wakings: [[285, 20]], end: '06:30' },
  // Dzisiaj: wpisy późniejsze niż „teraz” są pomijane.
  { naps: [['08:20', 55], ['11:15', 75], ['14:40', 60]], bed: '18:50', wakings: [[270, 20]], end: '06:30' },
]

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))

/** 7 pełnych dób i dzień bieżący, liczone wstecz od „teraz”. */
export function demoState(now: number): AppState {
  const today = dateKey(now - 6.5 * HOUR)
  const sleeps: Sleep[] = []
  const add = (s: Omit<Sleep, 'note' | 'wakings'> & Partial<Sleep>) => {
    if (s.start > now) return
    const cut = (t: number | null) => (t !== null && t > now ? null : t)
    sleeps.push({
      note: '', ...s, end: cut(s.end),
      wakings: (s.wakings ?? []).filter((w) => w.start <= now).map((w) => ({ ...w, end: cut(w.end) })),
    })
  }
  const start = addDays(today, -DAYS.length)
  add({ id: 'demo-start', kind: 'night', start: at(start, minutes('19:10')), end: at(addDays(start, 1), minutes('06:30')), wakings: [] })
  DAYS.forEach((d, i) => {
    const key = addDays(start, i + 1)
    d.naps.forEach(([t, len], j) =>
      add({ id: `demo-${i}-${j}`, kind: 'nap', start: at(key, minutes(t)), end: at(key, minutes(t) + len), note: d.notes?.[j] ?? '' }),
    )
    const bed = minutes(d.bed)
    add({
      id: `demo-${i}-noc`, kind: 'night', start: at(key, bed), end: at(addDays(key, 1), minutes(d.end)),
      wakings: d.wakings.map(([after, len], j) => ({ id: `demo-${i}-p${j}`, start: at(key, bed + after), end: at(key, bed + after + len), feeding: j === 0 })),
    })
  })
  return { version: 1, demo: true, settings: { birthDate: addDays(dateKey(now), -122), base: {}, learnFrom: null, maxNap: 120, configured: true }, sleeps }
}

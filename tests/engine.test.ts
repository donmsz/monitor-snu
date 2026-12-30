import { describe, expect, it } from 'vitest'
import { baseForAge, resolveBase } from '../src/engine/baseline'
import { buildDays, dayOf, sleptMinutes } from '../src/engine/days'
import { blend, BASE_NIGHT_AWAKE, findTrends, learn, learningHistory, maxWindow } from '../src/engine/learn'
import { advise, headline } from '../src/engine/recommend'
import { demoState } from '../src/lib/demo'
import { addDays, at, clock, HOUR, MIN, minuteOfDay } from '../src/lib/time'
import { emptyState } from '../src/storage/parse'
import type { Sleep } from '../src/types'

const base = baseForAge(17)
let seq = 0
const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const nap = (day: string, t: string, len: number | null): Sleep => ({
  id: `t${seq++}`, kind: 'nap', start: at(day, m(t)), end: len === null ? null : at(day, m(t)) + len * MIN, note: '', wakings: [],
})
const night = (day: string, from: string, to: string | null): Sleep => ({
  id: `t${seq++}`, kind: 'night', start: at(day, m(from)), end: to === null ? null : at(addDays(day, 1), m(to)), note: '', wakings: [],
})
const D = '2026-12-20'
/** Identyczne doby aż do rana dnia D. */
const regular = (count: number, naps: [string, number][], bed = '19:30', wake = '06:30'): Sleep[] => [
  night(addDays(D, -count - 1), bed, wake),
  ...Array.from({ length: count }, (_, i) => addDays(D, i - count)).flatMap((k) => [
    ...naps.map(([t, len]) => nap(k, t, len)), night(k, bed, wake),
  ]),
]
const run = (sleeps: Sleep[], now: number) => {
  const l = learn(sleeps, base, now)
  return { l, a: advise(sleeps, l, now) }
}

describe('profil bazowy', () => {
  it.each([8, 13, 17, 20, 26, 39, 52])('w wieku %i tyg. domyka dobę i mieści się w 12-16 h snu', (w) => {
    const b = baseForAge(w)
    const awake = b.firstWindow + b.lastWindow + (b.naps - 1) * b.midWindow
    expect(Math.abs(awake + b.daySleep + b.nightSleep + BASE_NIGHT_AWAKE - 1440)).toBeLessThanOrEqual(35)
    expect(b.daySleep + b.nightSleep).toBeGreaterThanOrEqual(12 * 60)
    expect(b.daySleep + b.nightSleep).toBeLessThanOrEqual(16 * 60)
  })
  it('ręczne poprawki mają pierwszeństwo przed wiekiem', () => {
    expect(resolveBase({ ...emptyState().settings, base: { naps: 3 } }, at(D, 0))).toEqual({ ...base, naps: 3 })
  })
})

describe('składanie dób', () => {
  it('noc po północy i drzemkę o świcie przypisuje do właściwego dnia', () => {
    expect(dayOf({ kind: 'night', start: at(D, 30) })).toBe(addDays(D, -1))
    expect(dayOf({ kind: 'nap', start: at(D, 330) })).toBe(D)
  })
  it('liczy okna, sumy i nocne czuwanie', () => {
    const n = night(D, '19:30', '06:30')
    n.wakings = [{ id: 'w', start: at(D, m('23:00')), end: at(D, m('23:20')), feeding: true }]
    const [, d] = buildDays([night(addDays(D, -1), '19:30', '06:30'), nap(D, '08:00', 60), nap(D, '11:00', 45), n], maxWindow(base))
    expect(d!.windows[0]).toEqual({ slot: 0, minutes: 90 })
    expect(d!.windows[1]).toEqual({ slot: 1, minutes: 120 })
    expect(d).toMatchObject({ daySleep: 105, nightSleep: 640, nightAwake: 20, wakings: 1 })
  })
  it('zbyt długą przerwę uznaje za brak wpisu i nie bierze doby do sum', () => {
    const l = learn([...regular(1, [['08:00', 40]])], base, at(D, m('07:00')))
    expect(l.days.at(-1)!.gap).toBe(true)
    expect(l.completeDays).toBe(0)
    expect(l.daySleep.value).toBe(base.daySleep)
  })
  it('noc zapisaną w dwóch częściach liczy jako jedną z przerwą', () => {
    const parts = [night(D, '19:00', '02:00'), { ...night(D, '19:00', '06:00'), start: at(addDays(D, 1), 150) }]
    expect(buildDays(parts, 300)[0]).toMatchObject({ nightSleep: 420 + 210, nightAwake: 30, wakings: 1 })
  })
  it('noc zmiany czasu ma rzeczywistą długość', () => {
    expect(sleptMinutes(night('2026-03-28', '19:30', '06:30'), Infinity)).toBe(600)
    expect(sleptMinutes(night('2026-10-24', '19:30', '06:30'), Infinity)).toBe(720)
  })
})

describe('uczenie', () => {
  const long: [string, number][] = [['08:45', 70], ['12:10', 70], ['15:35', 70]] // okna po 135 min
  it('bez danych zwraca profil bazowy', () => {
    const l = learn([], base, at(D, 600))
    expect(l.window(0).value).toBe(base.firstWindow)
    expect(l.window('bed').value).toBe(base.lastWindow)
    expect(l.trust).toBe(0)
  })
  it('zaufanie rośnie płynnie: mało po 1-2 dniach, przewaga danych po tygodniu', () => {
    const t = [1, 2, 4, 7, 14].map((n) => learn(regular(n, long), base, at(D, m('07:00'))).trust)
    expect(t).toEqual([...t].sort((a, b) => a - b))
    expect(t[0]).toBeLessThan(0.3)
    expect(t[1]).toBeLessThan(0.5)
    expect(t[3]).toBeGreaterThan(0.6)
    expect(t[4]).toBeGreaterThan(0.75)
  })
  it('okna zbliżają się do danych dziecka', () => {
    const l = learn(regular(10, long), base, at(D, m('07:00')))
    expect(l.window(0).own).toBeCloseTo(135)
    expect(l.window(0).value).toBeGreaterThan(120)
    expect(l.window(0).value).toBeLessThan(135)
  })
  it('nowsze dni ważą więcej', () => {
    const p = blend([{ value: 60, weight: 0.5 }, { value: 120, weight: 1 }], 90)
    expect(p.own).toBe(100)
  })
  it('nieznany numer okna skaluje do tempa dziecka', () => {
    expect(learn(regular(10, long), base, at(D, m('07:00'))).window(5).value).toBeGreaterThan(base.midWindow)
  })
  it('reset nauki pomija starsze wpisy', () => {
    const now = at(D, m('07:00'))
    expect(learn(regular(7, long), base, now, now).trust).toBe(0)
  })
  it('wykrywa przejście z 4 na 3 drzemki', () => {
    const four: [string, number][] = [['08:00', 45], ['10:30', 45], ['13:00', 45], ['16:00', 45]]
    const old = regular(8, four).filter((s) => s.start < at(addDays(D, -3), 0))
    const fresh = regular(3, long).slice(1)
    const l = learn([...old, ...fresh], base, at(D, m('07:00')))
    expect(l.trends.map((t) => t.id)).toEqual(['naps-down', 'longer'])
  })
  it('bez historii nie zgaduje trendu', () => {
    expect(findTrends(learn(regular(4, long), base, at(D, m('07:00'))).days)).toEqual([])
  })
  it('historia nauki kończy się na dzisiejszym stanie', () => {
    const now = at(D, m('07:00'))
    const h = learningHistory(regular(7, long), base, now, null)
    expect(h.at(-1)!.learned.trust).toBeCloseTo(learn(regular(7, long), base, now).trust)
  })
})

describe('rekomendacje', () => {
  const four: [string, number][] = [['08:00', 60], ['10:50', 60], ['13:40', 60], ['16:30', 60]]
  it('bez wpisów prosi o pierwszy', () => {
    expect(run([], at(D, 600)).a.status.type).toBe('empty')
  })
  it('po porannej pobudce planuje 4 drzemki i noc blisko 19:30', () => {
    const { a } = run([night(addDays(D, -1), '19:30', '06:30')], at(D, m('06:45')))
    expect(a.status).toMatchObject({ type: 'awake', next: 'nap' })
    expect(a.naps).toHaveLength(4)
    expect(Math.abs(a.naps[0]!.start - at(D, m('08:00')))).toBeLessThan(15 * MIN)
    expect(Math.abs(a.night!.start - at(D, m('19:30')))).toBeLessThan(30 * MIN)
  })
  it('podczas drzemki podaje długość i godzinę wybudzenia', () => {
    const { a } = run([...regular(5, four), nap(D, '08:00', null)], at(D, m('08:20')))
    expect(a.status.type).toBe('nap')
    const n = a.naps[0]!
    expect(n.start).toBe(at(D, m('08:00')))
    expect(n.range[0]).toBeLessThan(n.range[1])
    expect(n.wakeBy).toBeGreaterThan(n.start + n.range[0] * MIN)
    expect(n.wakeBy).toBeLessThanOrEqual(n.start + 120 * MIN)
  })
  it('godzina wybudzenia zgadza się z sugerowaną długością, także rano', () => {
    const { a } = run([...regular(5, four), nap(D, '08:00', null)], at(D, m('08:20')))
    for (const n of a.naps) expect(n.wakeBy).toBe(n.start + n.range[1] * MIN)
    expect(a.naps[0]!.wakeBy).toBeLessThanOrEqual(at(D, m('09:30')))
    expect(a.naps[0]!.wakeBy).toBeLessThan(a.naps[1]!.start)
  })
  it('po późnym zaśnięciu prognoza pobudki nie wypada po najpóźniejszej', () => {
    const { a } = run([...regular(5, four), ...four.map(([t, l]) => nap(D, t, l)), night(D, '21:30', null)], at(D, m('21:40')))
    expect(a.night!.capped).toBe(true)
    expect(a.night!.morning).toBeLessThanOrEqual(a.night!.wakeBy)
    expect(a.night!.sleep).toBeGreaterThanOrEqual(a.night!.goal * 0.9 - 0.01)
    expect(a.why.night.join()).toContain('Zaśnięcie jest późne')
  })
  it('późną drzemkę ogranicza ze względu na noc', () => {
    const { a } = run([...regular(5, four), nap(D, '08:00', 60), nap(D, '10:50', 60), nap(D, '14:00', 50), nap(D, '17:20', null)], at(D, m('17:30')))
    expect(a.naps[0]!.wakeBy).toBeLessThan(at(D, m('18:45')))
    expect(a.why.wake[0]).toContain('Przed nocą')
  })
  it('po dużej ilości snu w dzień ogranicza kolejną drzemkę', () => {
    const { a } = run([...regular(5, four), nap(D, '08:00', 110), nap(D, '11:40', 110), nap(D, '15:20', null)], at(D, m('15:30')))
    expect(a.naps[0]!.wakeBy - a.naps[0]!.start).toBeLessThan(70 * MIN)
    expect(a.why.wake[0]).toContain('Dzienny cel')
  })
  it('krótka drzemka skraca następne okno', () => {
    const { a } = run([...regular(5, four), nap(D, '08:00', 25)], at(D, m('08:30')))
    expect(a.why.when.join()).toContain('skracam okno')
  })
  it('wieczorem kieruje w noc zamiast w kolejną drzemkę', () => {
    const { a } = run([...regular(5, four), ...four.map(([t, l]) => nap(D, t, l))], at(D, m('18:30')))
    expect(a.status).toMatchObject({ type: 'awake', next: 'night' })
    expect(a.naps).toEqual([])
  })
  it('przekroczone okno przestaje się przesuwać razem z zegarem', () => {
    const sleeps = [...regular(5, four), nap(D, '08:00', 60)]
    const bests = ['11:20', '11:40', '12:00'].map((t) => {
      const s = run(sleeps, at(D, m(t))).a.status
      return s.type === 'awake' ? s.best : 0
    })
    expect(new Set(bests).size).toBe(1)
    expect(headline(run(sleeps, at(D, m('12:00'))).a, at(D, m('12:00'))).detail).toContain('minęła')
  })
  it('podpowiedź długości nie zmienia się w trakcie drzemki', () => {
    const sleeps = [...regular(5, four), nap(D, '08:00', 60), nap(D, '10:50', 60), nap(D, '14:40', null)]
    const seen = ['14:41', '15:00', '15:20', '15:50'].map((t) => {
      const n = run(sleeps, at(D, m(t))).a.naps[0]!
      return JSON.stringify([n.range, n.wakeBy])
    })
    expect(new Set(seen).size).toBe(1)
  })
  it('po przegapionej drzemce proponuje wcześniejszą, ale nie popołudniową noc', () => {
    const { a } = run([...regular(5, four), nap(D, '08:00', 60), nap(D, '10:50', 60), nap(D, '13:40', 60)], at(D, m('18:40')))
    expect(a.status).toMatchObject({ type: 'awake', next: 'night' })
    expect(a.status.type === 'awake' && a.status.best).toBeGreaterThan(at(D, m('18:00')))
  })
  it('mniej snu w dzień wydłuża prognozę nocy', () => {
    const at1930 = at(D, m('19:40'))
    const poor = run([...regular(5, four), nap(D, '08:00', 40), nap(D, '11:00', 40), nap(D, '14:30', 40), night(D, '19:30', null)], at1930).a
    const usual = run([...regular(5, four), ...four.map(([t, l]) => nap(D, t, l)), night(D, '19:30', null)], at1930).a
    expect(poor.night!.sleep).toBeGreaterThan(usual.night!.sleep + 20)
    expect(usual.daySoFar).toBe(240)
  })
  it('w nocy po północy nadal zna drzemki z minionego dnia', () => {
    const sleeps = [...regular(5, four), ...four.map(([t, l]) => nap(D, t, l)), night(D, '19:30', null)]
    const { a } = run(sleeps, at(addDays(D, 1), 180))
    expect(a.done).toHaveLength(4)
    expect(a.status.type).toBe('night')
  })
  it('przy starych danych prosi o uzupełnienie zamiast zgadywać', () => {
    expect(run([nap(D, '08:00', 60)], at(D, m('18:00'))).a.status.type).toBe('stale')
  })
  it('co 10 minut doby demo daje spójny plan', () => {
    const start = at(D, 0)
    for (let i = 0; i < 288; i++) {
      const now = start + i * 10 * MIN
      const { sleeps } = demoState(now)
      const { a } = run(sleeps, now)
      const label = `${clock(now)} ${a.status.type}`
      expect(['awake', 'nap', 'night', 'night-waking'], label).toContain(a.status.type)
      headline(a, now)
      let prev = 0
      for (const n of a.naps) {
        expect(n.start, label).toBeGreaterThan(prev)
        expect(n.length, label).toBeGreaterThanOrEqual(20)
        expect(n.range[1], label).toBeGreaterThan(n.range[0])
        expect(n.wakeBy, label).toBe(n.start + n.range[1] * MIN)
        prev = n.end
      }
      expect(a.night!.start, label).toBeGreaterThanOrEqual(prev)
      expect(a.night!.morning, label).toBeLessThanOrEqual(a.night!.wakeBy)
      expect(minuteOfDay(a.night!.start), label).toBeGreaterThan(18 * 60)
      expect(minuteOfDay(a.night!.start), label).toBeLessThan(21 * 60)
      expect(a.night!.morning - a.night!.start, label).toBeGreaterThan(9 * HOUR)
      expect(Object.values(a.why).flat().join(), label).not.toMatch(/NaN|undefined|Infinity/)
    }
  })
})

describe('ustawienia rodzica', () => {
  it('pora zasypiania poza zwykłymi granicami nie jest ucinana', () => {
    const late = { ...base, bedtime: m('22:45') }
    const early = { ...base, bedtime: m('17:15') }
    const at15 = (b: typeof base) => {
      const sleeps = [night(addDays(D, -1), '20:00', '07:00'), nap(D, '14:20', 40)]
      return minuteOfDay(advise(sleeps, learn([], b, at(D, 900)), at(D, 900)).night!.start)
    }
    expect(at15(late)).toBeGreaterThan(m('21:45'))
    expect(at15(late)).toBeGreaterThan(at15(base) + 60)
    expect(at15(early)).toBeLessThan(at15(base))
  })
  it.each([45, 60, 90, 180])('drzemka nie przekracza ustawionych %i min', (maxNap) => {
    const now = at(D, m('09:00'))
    const long = { ...base, naps: 1, daySleep: 300 }
    const a = advise([night(addDays(D, -1), '19:30', '07:00')], learn([], long, now), now, maxNap)
    expect(a.naps.length).toBeGreaterThan(0)
    for (const n of a.naps) expect(n.range[1]).toBeLessThanOrEqual(maxNap)
  })
})

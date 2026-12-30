import { describe, expect, it } from 'vitest'
import { changeKind, endSleep, endWaking, putSleep, startSleep, startWaking } from '../src/lib/actions'
import { demoState } from '../src/lib/demo'
import { at, dur, MIN, plural } from '../src/lib/time'
import { emptyState, parseState } from '../src/storage/parse'
import { LocalRepository } from '../src/storage/repository'
import type { Sleep } from '../src/types'

const T = at('2026-12-20', 600)
const t = (min: number) => T + min * MIN

describe('akcje', () => {
  it('drzemka: start i koniec', () => {
    const s = endSleep(startSleep([], 'nap', t(0), t(0)), t(50), t(50))
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ kind: 'nap', start: t(0), end: t(50) })
  })
  it('nie pozwala zacząć snu w trakcie innego ani nałożyć wpisów', () => {
    const open = startSleep([], 'nap', t(0), t(0))
    expect(() => startSleep(open, 'nap', t(10), t(10))).toThrow('trwa od')
    const done = endSleep(open, t(50), t(60))
    expect(() => startSleep(done, 'nap', t(40), t(60))).toThrow('nakłada')
    expect(() => endSleep(done, t(60), t(60))).toThrow('nie trwa')
  })
  it('odrzuca przyszłość i odwrócone godziny', () => {
    expect(() => startSleep([], 'nap', t(5), t(0))).toThrow('przyszłości')
    expect(() => endSleep(startSleep([], 'nap', t(0), t(9)), t(-5), t(9))).toThrow('później')
  })
  it('nocna pobudka, a potem poranna w jej trakcie', () => {
    let s = startSleep([], 'night', t(0), t(0))
    s = endWaking(startWaking(s, t(200), true, t(200)), t(220), t(220))
    s = startWaking(s, t(500), false, t(500))
    s = endSleep(s, t(515), t(515))
    expect(s[0]!.end).toBe(t(500))
    expect(s[0]!.wakings).toHaveLength(1)
  })
  it('zmiana nocy na drzemkę usuwa pobudki', () => {
    const s = startWaking(startSleep([], 'night', t(0), t(0)), t(10), false, t(10))
    expect(changeKind(s, s[0]!.id, 'nap', t(20))[0]!.wakings).toEqual([])
  })
  it('pobudka musi mieścić się w nocy', () => {
    const s: Sleep = { id: 'a', kind: 'night', start: t(0), end: t(100), note: '', wakings: [{ id: 'w', start: t(90), end: t(120), feeding: false }] }
    expect(() => putSleep([], s, t(200))).toThrow('mieścić')
  })
})

describe('dane', () => {
  it('demo przechodzi walidację i przeżywa zapis', () => {
    const d = demoState(T)
    expect(parseState(JSON.parse(JSON.stringify(d)))).toEqual(d)
    expect(d.sleeps.filter((s) => s.kind === 'night').length).toBe(8)
  })
  it('stary dziennik jest już skonfigurowany, a nowy czeka na ekran startowy', () => {
    const old = parseState({ version: 1, sleeps: [], settings: { birthDate: '2026-01-01', base: {}, learnFrom: null } })
    expect(old.settings).toMatchObject({ configured: true, maxNap: 120 })
    expect(parseState(emptyState())).toEqual(emptyState())
    expect(parseState({ version: 1, sleeps: [], settings: { maxNap: 999 } }).settings.maxNap).toBe(120)
  })
  it('odrzuca obce i zepsute pliki', () => {
    expect(() => parseState({ version: 9 })).toThrow('Rytm Snu')
    expect(() => parseState({ version: 1, sleeps: [{ kind: 'nap', start: 'x' }] })).toThrow('zaśnięcia')
    expect(() => parseState({ version: 1, sleeps: [{ kind: 'nap', start: t(0), end: t(60) }, { kind: 'nap', start: t(30), end: t(90) }] })).toThrow('nakłada')
  })
  it('dane przykładowe nie ruszają prawdziwych, a uszkodzone są odkładane', async () => {
    const map = new Map<string, string>()
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } as unknown as Storage
    const repo = new LocalRepository(store)
    const real = { ...demoState(T), demo: false, sleeps: startSleep([], 'nap', t(0), t(0)) }
    await repo.save(real)
    await repo.save(demoState(T))
    expect((await repo.load())!.demo).toBe(true)
    await repo.dropDemo()
    expect(await repo.load()).toEqual(real)
    map.set('rytm-snu', '{zepsute')
    expect(await repo.load()).toBeNull()
    expect(map.get('rytm-snu-uszkodzone')).toBe('{zepsute')
  })
  it('formaty', () => {
    expect([dur(45), dur(60), dur(75)]).toEqual(['45 min', '1 h', '1 h 15 min'])
    expect([1, 3, 5, 12, 22].map((n) => plural(n, 'a', 'b', 'c'))).toEqual(['a', 'b', 'c', 'c', 'b'])
  })
})

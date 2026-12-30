import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../server/app'
import { at, MIN } from '../src/lib/time'
import { merge } from '../src/storage/merge'
import { emptyState, parseState } from '../src/storage/parse'
import { LocalRepository } from '../src/storage/repository'
import { SyncRepository } from '../src/storage/sync'
import type { AppState, Sleep } from '../src/types'

const T = at('2026-12-20', 600)
const nap = (id: string, from: number, to: number | null): Sleep => ({ id, kind: 'nap', start: T + from * MIN, end: to === null ? null : T + to * MIN, note: '', wakings: [] })
const S = (...sleeps: Sleep[]): AppState => ({ ...emptyState(), sleeps })
const ids = (s: AppState) => s.sleeps.map((x) => x.id)

describe('łączenie', () => {
  it('sumuje wpisy z obu stron i szanuje usunięcia', () => {
    const base = S(nap('a', 0, 30), nap('b', 60, 90))
    const { state } = merge(base, S(nap('b', 60, 90), nap('m', 200, 230)), S(nap('a', 0, 30), nap('b', 60, 95), nap('t', 300, 330)))
    expect(ids(state)).toEqual(['b', 'm', 't'])
    expect(state.sleeps[0]!.end).toBe(T + 95 * MIN)
  })
  it('ten sam sen kliknięty na dwóch telefonach zostaje jeden, z godziną pobudki', () => {
    const { state, skipped } = merge(S(), S(nap('m', 1, 40)), S(nap('t', 0, null)))
    expect(state.sleeps).toEqual([nap('t', 0, 40)])
    expect(skipped).toEqual([])
  })
  it('kolizję rozstrzyga na korzyść serwera i zgłasza ją', () => {
    const { state, skipped } = merge(S(), S(nap('m', 60, 130)), S(nap('t', 0, 90)))
    expect(ids(state)).toEqual(['t'])
    expect(skipped).toHaveLength(1)
    expect(() => parseState(state)).not.toThrow()
  })
  it('ustawienia łączy polami', () => {
    const set = (p: Partial<AppState['settings']>) => ({ ...S(), settings: { ...emptyState().settings, ...p } })
    expect(merge(S(), set({ base: { naps: 3 } }), set({ birthDate: '2026-01-01' })).state.settings).toEqual({ ...emptyState().settings, birthDate: '2026-01-01', base: { naps: 3 } })
    expect(merge(S(), set({ maxNap: 90 }), set({ configured: true })).state.settings).toMatchObject({ maxNap: 90, configured: true })
  })
})

describe('serwer i dwa telefony', () => {
  let dir: string, url: string, server: ReturnType<typeof createApp>
  const start = async () => {
    server = createApp(dir)
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }
  const stop = () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()) })
  beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'sen-')); await start() })
  afterEach(async () => { await stop(); rmSync(dir, { recursive: true }) })

  function phone() {
    const map = new Map<string, string>()
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } as unknown as Storage
    let online = true
    const repo = new SyncRepository(store, (p, i) => (online ? fetch(url + String(p), i) : Promise.reject(new TypeError('offline'))))
    const local = new LocalRepository(store)
    return {
      repo, set: (s: AppState) => local.save(s), get: () => local.readReal() ?? emptyState(),
      net: (v: boolean) => { online = v },
    }
  }

  it('wpis z jednego telefonu trafia na drugi, a zmiany offline się łączą', async () => {
    const [a, b] = [phone(), phone()]
    await a.set(S(nap('1', 0, 30)))
    await a.repo.sync()
    await b.repo.sync()
    expect(ids(b.get())).toEqual(['1'])
    b.net(false)
    await b.set(S(nap('1', 0, 30), nap('2', 100, 130)))
    await b.repo.sync()
    await a.set(S(nap('1', 0, 30), nap('3', 200, 230)))
    await a.repo.sync()
    b.net(true)
    await b.repo.sync()
    await a.repo.sync()
    expect(ids(a.get())).toEqual(['1', '2', '3'])
    expect(b.get()).toEqual(a.get())
  })
  it('równoczesny zapis z wielu telefonów niczego nie gubi', async () => {
    const phones = Array.from({ length: 4 }, phone)
    await Promise.all(phones.map((p, i) => p.set(S(nap(`p${i}`, i * 100, i * 100 + 30)))))
    await Promise.all(phones.map((p) => p.repo.sync()))
    await Promise.all(phones.map((p) => p.repo.sync()))
    for (const p of phones) expect(ids(p.get())).toEqual(['p0', 'p1', 'p2', 'p3'])
  })
  it('dane przeżywają restart, a usunięcie wielu wpisów zostawia kopię', async () => {
    const a = phone()
    await a.set(S(nap('1', 0, 30), nap('2', 60, 90), nap('3', 120, 150)))
    await a.repo.sync()
    await stop()
    await start()
    const b = phone()
    await b.repo.sync()
    expect(ids(b.get())).toHaveLength(3)
    await b.set(S())
    await b.repo.sync()
    await a.repo.sync()
    expect(ids(a.get())).toEqual([])
    const copy = readdirSync(join(dir, 'kopie'))
    expect(JSON.parse(readFileSync(join(dir, 'kopie', copy[0]!), 'utf8')).state.sleeps).toHaveLength(3)
  })
  it('odrzuca złe dane, starą wersję i obcy typ', async () => {
    const put = (body: unknown, type = 'application/json') => fetch(`${url}/api/state`, { method: 'PUT', headers: { 'Content-Type': type }, body: JSON.stringify(body) }).then((r) => r.status)
    expect(await put({ rev: 0, state: { version: 1, sleeps: [{ start: 'x' }] } })).toBe(400)
    expect(await put({ rev: 7, state: S() })).toBe(409)
    expect(await put({ rev: 0, state: S() }, 'text/plain')).toBe(415)
  })
  it('uszkodzony plik zatrzymuje start zamiast zostać nadpisany', () => {
    writeFileSync(join(dir, 'dziennik.json'), '{zepsute')
    expect(() => createApp(dir)).toThrow()
  })
})

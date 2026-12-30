import type { AppState } from '../types'
import { merge, same } from './merge'
import { emptyState, parseState } from './parse'
import { LocalRepository, type Repository } from './repository'

const META = 'rytm-snu-sync'
const PERIOD = 15_000

export interface SyncStatus {
  state: 'connecting' | 'saved' | 'offline' | 'login' | 'error'
  /** Wpisy pominięte, bo kolidowały z zapisanymi na innym urządzeniu. */
  skipped: string[]
}
/** Ostatnia wersja wspólna z serwerem. */
interface Meta { rev: number; base: AppState }

let status: SyncStatus = { state: 'connecting', skipped: [] }
const watchers = new Set<() => void>()
const setStatus = (patch: Partial<SyncStatus>) => {
  const next = { ...status, ...patch }
  if (same(next, status)) return
  status = next
  watchers.forEach((w) => w())
}
export const getSyncStatus = () => status
export const watchSync = (w: () => void) => {
  watchers.add(w)
  return () => void watchers.delete(w)
}
export const clearSkipped = () => setStatus({ skipped: [] })

class LoginNeeded extends Error {}
class ServerError extends Error {}

/**
 * Dziennik jest zapisywany od razu w przeglądarce, a potem wysyłany na serwer.
 * Bez sieci aplikacja działa dalej i dosyła zmiany po powrocie połączenia.
 */
export class SyncRepository implements Repository {
  private local: LocalRepository
  private changed = new Set<() => void>()
  private running = false
  private again = false

  constructor(private store: Storage = localStorage, private http: typeof fetch = (...a) => fetch(...a)) {
    this.local = new LocalRepository(store)
  }

  load() { return this.local.load() }
  dropDemo() { return this.local.dropDemo() }
  async save(state: AppState) {
    const done = this.local.save(state)
    if (!state.demo) void this.sync()
    return done
  }
  subscribe(changed: () => void) {
    this.changed.add(changed)
    const stop = this.local.subscribe(changed)
    const tick = () => { if (document.visibilityState === 'visible') void this.sync() }
    const timer = setInterval(tick, PERIOD)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('online', tick)
    tick()
    return () => {
      this.changed.delete(changed)
      stop()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('online', tick)
    }
  }

  private meta(): Meta {
    try {
      const m = JSON.parse(this.store.getItem(META) ?? '') as { rev: number; base: unknown }
      return { rev: m.rev, base: parseState(m.base) }
    } catch {
      return { rev: -1, base: emptyState() }
    }
  }
  private setMeta(m: Meta) { this.store.setItem(META, JSON.stringify(m)) }

  private async call(path: string, init?: RequestInit): Promise<Response> {
    const res = await this.http(path, { ...init, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15_000) })
    // Cloudflare Access odsyła do logowania, gdy sesja wygasła.
    if (res.type === 'opaqueredirect' || res.status === 401 || res.status === 403) throw new LoginNeeded()
    // 502-504: serwer danych chwilowo nie działa.
    if (res.status >= 502) throw new TypeError('Serwer niedostępny')
    if (!res.ok && res.status !== 409) throw new ServerError(String(res.status))
    return res
  }

  async sync(): Promise<void> {
    if (this.running) { this.again = true; return }
    this.running = true
    try {
      for (let i = 0; i < 6; i++) {
        this.again = false
        if ((await this.round()) && !this.again) break
      }
      setStatus({ state: 'saved' })
    } catch (e) {
      setStatus({ state: e instanceof LoginNeeded ? 'login' : e instanceof TypeError || e instanceof DOMException ? 'offline' : 'error' })
    } finally {
      this.running = false
    }
  }

  /** Pobiera zmiany, łączy i wysyła własne. Zwraca false, gdy trzeba powtórzyć. */
  private async round(): Promise<boolean> {
    const res = await this.call(`/api/state?rev=${this.meta().rev}`)
    if (res.status !== 204) {
      const body = (await res.json()) as { rev: number; state: unknown }
      const theirs = body.state === null ? emptyState() : parseState(body.state)
      // Od tego miejsca do zapisu nie ma await, więc kliknięcie nie wejdzie w środek.
      const mine = this.local.readReal() ?? emptyState()
      const { state, skipped } = merge(this.meta().base, mine, theirs)
      this.setMeta({ rev: body.rev, base: theirs })
      if (skipped.length) setStatus({ skipped: [...status.skipped, ...skipped] })
      if (!same(state, mine)) {
        void this.local.save(state)
        this.changed.forEach((c) => c())
      }
    }
    const meta = this.meta()
    const mine = this.local.readReal() ?? emptyState()
    if (same(mine, meta.base)) return true
    const put = await this.call('/api/state', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rev: meta.rev, state: mine }),
    })
    if (put.status === 409) return false
    this.setMeta({ rev: ((await put.json()) as { rev: number }).rev, base: mine })
    return true
  }
}

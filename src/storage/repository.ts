import type { AppState } from '../types'
import { parseState } from './parse'

/**
 * Jedyne miejsce, które wie, gdzie leżą dane. Metody są asynchroniczne, żeby wersję z serwerem
 * dało się podłączyć bez zmian w reszcie aplikacji.
 */
export interface Repository {
  load(): Promise<AppState | null>
  save(state: AppState): Promise<void>
  /** Kończy tryb przykładowy; prawdziwy dziennik zostaje nietknięty. */
  dropDemo(): Promise<void>
  /** Zmiany z innej karty lub urządzenia. */
  subscribe(changed: () => void): () => void
}

const KEY = 'rytm-snu'
const DEMO_KEY = 'rytm-snu-demo'

/** Dane przykładowe mają osobny klucz, więc nigdy nie nadpiszą prawdziwych wpisów. */
export class LocalRepository implements Repository {
  constructor(private store: Storage = localStorage) {}

  async load(): Promise<AppState | null> {
    return this.read(DEMO_KEY) ?? this.read(KEY)
  }

  /** Własny dziennik, także wtedy, gdy na ekranie są dane przykładowe. */
  readReal(): AppState | null {
    return this.read(KEY)
  }

  private read(key: string): AppState | null {
    const raw = this.store.getItem(key)
    if (!raw) return null
    try {
      return parseState(JSON.parse(raw))
    } catch {
      // Nie nadpisuj po cichu danych, których nie da się odczytać.
      this.store.setItem(`${key}-uszkodzone`, raw)
      return null
    }
  }

  async save(state: AppState): Promise<void> {
    this.store.setItem(state.demo ? DEMO_KEY : KEY, JSON.stringify(state))
  }

  async dropDemo(): Promise<void> {
    this.store.removeItem(DEMO_KEY)
  }

  subscribe(changed: () => void): () => void {
    const l = (e: StorageEvent) => {
      if (e.key === KEY || e.key === DEMO_KEY || e.key === null) changed()
    }
    window.addEventListener('storage', l)
    return () => window.removeEventListener('storage', l)
  }
}

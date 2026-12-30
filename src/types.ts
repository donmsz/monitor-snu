/** Wszystkie chwile to znaczniki czasu w ms, wszystkie długości to minuty. */
export interface Waking {
  id: string
  start: number
  end: number | null
  feeding: boolean
}

export interface Sleep {
  id: string
  kind: 'nap' | 'night'
  start: number
  /** null = sen trwa */
  end: number | null
  note: string
  /** Pobudki nocne; przy drzemce zawsze puste. */
  wakings: Waking[]
}

/** Profil bazowy: punkt startowy, zanim model pozna dziecko. */
export interface Base {
  firstWindow: number
  midWindow: number
  lastWindow: number
  naps: number
  daySleep: number
  nightSleep: number
  /** Minuta doby, np. 1170 = 19:30. */
  bedtime: number
}

export interface Settings {
  birthDate: string | null
  /** Ręczne poprawki profilu bazowego. */
  base: Partial<Base>
  /** Model uczy się tylko z wpisów od tej chwili (reset nauki nie kasuje dziennika). */
  learnFrom: number | null
  /** Najdłuższa drzemka w minutach. */
  maxNap: number
  /** False do końca pierwszej konfiguracji. */
  configured: boolean
}

export interface AppState {
  version: 1
  demo: boolean
  settings: Settings
  sleeps: Sleep[]
}

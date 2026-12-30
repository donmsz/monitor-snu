import { useState } from 'react'
import { ageWeeks, baseForAge, resolveBase } from '../engine/baseline'
import { dateKey, dur, minuteClock, plural } from '../lib/time'
import { BASE_LIMITS, MAX_NAP_LIMITS } from '../storage/parse'
import type { Base, Settings } from '../types'

export interface ProfileProps { value: Settings; onChange: (patch: Partial<Settings>) => void }
interface Field { key: keyof Base; label: string; unit: string; hint?: string }

const MAIN: Field[] = [
  { key: 'bedtime', label: 'Pora zasypiania na noc', unit: '' },
  { key: 'naps', label: 'Liczba drzemek w dzień', unit: '', hint: 'Połówka, np. 3,5, gdy raz są 3, a raz 4.' },
]
const REST: Field[] = [
  { key: 'firstWindow', label: 'Czuwanie przed pierwszą drzemką', unit: 'min' },
  { key: 'midWindow', label: 'Czuwanie między drzemkami', unit: 'min' },
  { key: 'lastWindow', label: 'Czuwanie przed nocą', unit: 'min' },
  { key: 'daySleep', label: 'Sen w dzień razem', unit: 'min' },
  { key: 'nightSleep', label: 'Sen w nocy razem', unit: 'min' },
]

/** Zapisuje dopiero po wyjściu z pola, żeby nie poprawiać liczby w trakcie pisania. */
function NumberField({ label, unit = '', hint, time, value, limits: [lo, hi], step, changed, onSave }: {
  label: string; unit?: string; hint?: string; time?: boolean; value: number; limits: [number, number]; step?: number; changed?: boolean; onSave: (n: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = time ? Number(draft.slice(0, 2)) * 60 + Number(draft.slice(3)) : Number(draft)
    if (draft && Number.isFinite(n) && n !== value) onSave(Math.min(hi, Math.max(lo, n)))
    setDraft(null)
  }
  const range = time ? `${minuteClock(lo)}–${minuteClock(hi)}` : `${lo}–${hi}`
  return (
    <label className="grid content-start gap-1 text-sm">
      <span>{label}{unit && ` (${unit})`}{changed && <span className="text-mute">, zmienione</span>}</span>
      <input
        className="field" type={time ? 'time' : 'number'} inputMode={time ? undefined : 'decimal'}
        min={time ? minuteClock(lo) : lo} max={time ? minuteClock(hi) : hi} step={time ? undefined : step}
        value={draft ?? (time ? minuteClock(value) : String(value))}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
      />
      <span className="text-mute">{hint ?? `Zakres ${range}${unit && ` ${unit}`}`}</span>
    </label>
  )
}

/** Dane dziecka i jego zwykły rytm: wspólne dla pierwszego uruchomienia i Ustawień. */
export function ProfileFields({ value, onChange }: ProfileProps) {
  const now = Date.now()
  const base = resolveBase(value, now)
  const weeks = Math.floor(ageWeeks(value, now))
  const standard = baseForAge(ageWeeks(value, now))
  const total = base.daySleep + base.nightSleep
  const field = (f: Field) => (
    <NumberField
      key={f.key} label={f.label} unit={f.unit} hint={f.hint} time={f.key === 'bedtime'} value={base[f.key]} limits={BASE_LIMITS[f.key]} step={f.key === 'naps' ? 0.5 : 5}
      changed={value.base[f.key] !== undefined && value.base[f.key] !== standard[f.key]}
      onSave={(n) => onChange({ base: { ...value.base, [f.key]: n } })}
    />
  )
  return (
    <div className="grid gap-4">
      <label className="grid gap-1 text-sm sm:max-w-60">Data urodzenia dziecka
        <input type="date" className="field" max={dateKey(now)} value={value.birthDate ?? ''} onChange={(e) => onChange({ birthDate: e.target.value || null })} />
      </label>
      <p className="text-sm text-mute">
        {value.birthDate
          ? `Wartości poniżej są typowe dla wieku ${weeks} ${plural(weeks, 'tydzień', 'tygodnie', 'tygodni')}. Zmień te, które u Was są inne.`
          : 'Bez daty przyjmuję 4 miesiące.'}
        {value.birthDate && weeks < 8 && ' Poniżej 8 tygodni rytm dopiero się kształtuje, więc podpowiedzi traktuj luźno.'}
        {value.birthDate && weeks > 56 && ' Profil jest przygotowany dla dzieci do 12 miesięcy, więc sprawdź każdą wartość.'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">{MAIN.map(field)}</div>
      <details>
        <summary className="link cursor-pointer">Dokładniejsze ustawienia</summary>
        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          {REST.map(field)}
          <NumberField label="Najdłuższa drzemka" unit="min" value={value.maxNap} limits={MAX_NAP_LIMITS} step={5} hint="Po tym czasie aplikacja radzi obudzić dziecko." onSave={(maxNap) => onChange({ maxNap })} />
        </div>
      </details>
      {(total < 720 || total > 960) && weeks >= 17 && <p className="rounded-xl bg-warm-bg p-3 text-warm">Razem {dur(total)} snu na dobę. Zalecenie dla 4–12 miesięcy to 12–16 h.</p>}
      {Object.keys(value.base).length > 0 && <button type="button" className="btn justify-self-start" onClick={() => onChange({ base: {} })}>Przywróć wartości dla wieku</button>}
    </div>
  )
}

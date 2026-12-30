import { Plus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { putSleep, uid } from '../lib/actions'
import { fromInput, HOUR, MIN, toInput } from '../lib/time'
import { changeSleeps } from '../storage/store'
import type { Sleep } from '../types'

const NOTES = ['marudzenie', 'w wózku', 'na rękach', 'choroba']

/** Nowy wpis podpowiada ostatnią godzinę; rodzaj zależy od pory. */
export function blankSleep(now: number): Sleep {
  const h = new Date(now).getHours()
  return { id: uid(), kind: h >= 21 || h < 8 ? 'night' : 'nap', start: now - HOUR, end: now, note: '', wakings: [] }
}

export function SleepForm({ sleep, isNew, onClose }: { sleep: Sleep; isNew: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState(sleep.kind)
  const [start, setStart] = useState(toInput(sleep.start))
  const [end, setEnd] = useState(sleep.end === null ? '' : toInput(sleep.end))
  const [note, setNote] = useState(sleep.note)
  const [wakings, setWakings] = useState(() =>
    sleep.wakings.map((w) => ({ id: w.id, start: toInput(w.start), end: w.end === null ? '' : toInput(w.end), feeding: w.feeding })),
  )
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)

  useEffect(() => ref.current?.showModal(), [])

  // Pole ma dokładność do minuty; nietknięta godzina zachowuje sekundy.
  const keep = (text: string, old: number | null) => (old !== null && toInput(old) === text ? old : fromInput(text))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const s = keep(start, sleep.start)
    if (s === null) return setError('Podaj godzinę zaśnięcia.')
    const ws = kind === 'nap' ? [] : wakings.map((w) => {
      const old = sleep.wakings.find((x) => x.id === w.id)
      return { id: w.id, start: keep(w.start, old?.start ?? null) ?? 0, end: keep(w.end, old?.end ?? null), feeding: w.feeding }
    })
    try {
      const next: Sleep = { ...sleep, kind, start: s, end: keep(end, sleep.end), note: note.trim(), wakings: ws }
      changeSleeps(isNew ? 'Dodano wpis' : 'Zapisano zmiany', (all) => putSleep(all, next, Date.now()))
      onClose()
    } catch (err) {
      setError((err as Error).message)
    }
  }
  const setW = (id: string, patch: Partial<(typeof wakings)[number]>) =>
    setWakings((ws) => ws.map((w) => (w.id === id ? { ...w, ...patch } : w)))
  const addWaking = () => {
    const from = (fromInput(start) ?? Date.now()) + 3 * HOUR
    setWakings((ws) => [...ws, { id: uid(), start: toInput(from), end: toInput(from + 15 * MIN), feeding: true }])
  }

  return (
    <dialog
      ref={ref} onClose={onClose} aria-labelledby="form-title"
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-line bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:my-auto sm:rounded-2xl sm:p-6"
    >
      <form onSubmit={submit} className="grid gap-4">
        <div className="flex items-center justify-between">
          <h2 id="form-title" className="text-xl font-semibold">{isNew ? 'Nowy wpis' : 'Edycja wpisu'}</h2>
          <button type="button" className="grid size-11 place-items-center" aria-label="Zamknij" onClick={() => ref.current?.close()}><X aria-hidden /></button>
        </div>
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Rodzaj snu</legend>
          {([['nap', 'Drzemka'], ['night', 'Sen nocny']] as const).map(([k, label]) => (
            <label key={k} className="chip min-h-11!">
              <input type="radio" name="kind" className="sr-only" checked={kind === k} onChange={() => setKind(k)} />{label}
            </label>
          ))}
        </fieldset>
        <label className="grid gap-1">Zaśnięcie
          <input type="datetime-local" required className="field" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="grid gap-1">{kind === 'nap' ? 'Pobudka' : 'Pobudka poranna'}
          <input type="datetime-local" className="field" value={end} onChange={(e) => setEnd(e.target.value)} />
          <span className="text-sm text-mute">Zostaw puste, jeśli dziecko jeszcze śpi.</span>
        </label>

        {kind === 'night' && (
          <fieldset className="grid gap-2">
            <legend className="mb-1">Nocne pobudki <span className="text-mute">(opcjonalnie)</span></legend>
            {wakings.map((w, i) => (
              <div key={w.id} className="grid gap-2 rounded-xl border border-line p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <input type="datetime-local" required className="field" aria-label={`Pobudka ${i + 1}: początek`} value={w.start} onChange={(e) => setW(w.id, { start: e.target.value })} />
                  <input type="datetime-local" className="field" aria-label={`Pobudka ${i + 1}: koniec`} value={w.end} onChange={(e) => setW(w.id, { end: e.target.value })} />
                </div>
                <div className="flex items-center justify-between">
                  <label className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" className="size-5" checked={w.feeding} onChange={(e) => setW(w.id, { feeding: e.target.checked })} />Karmienie
                  </label>
                  <button type="button" className="grid size-11 place-items-center text-bad" aria-label={`Usuń pobudkę ${i + 1}`} onClick={() => setWakings((ws) => ws.filter((x) => x.id !== w.id))}><Trash2 size={20} aria-hidden /></button>
                </div>
              </div>
            ))}
            <button type="button" className="link justify-self-start" onClick={addWaking}><Plus size={18} aria-hidden />Dodaj pobudkę</button>
          </fieldset>
        )}

        <div className="grid gap-2">
          <label className="grid gap-1">Notatka
            <input className="field" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            {NOTES.map((n) => (
              <button key={n} type="button" className="chip" onClick={() => setNote((x) => (x.includes(n) ? x : x ? `${x}, ${n}` : n))}>{n}</button>
            ))}
          </div>
        </div>

        {error && <p role="alert" className="rounded-xl bg-bad-bg p-3 text-bad">{error}</p>}
        <div className="flex gap-2">
          {!isNew && (
            <button
              type="button" className="btn btn-bad"
              onClick={() => {
                if (!confirm) return setConfirm(true)
                changeSleeps('Usunięto wpis', (all) => all.filter((x) => x.id !== sleep.id))
                onClose()
              }}
            >
              <Trash2 size={18} aria-hidden />{confirm ? 'Na pewno usuń' : 'Usuń'}
            </button>
          )}
          <button className="btn btn-main flex-1">Zapisz</button>
        </div>
      </form>
    </dialog>
  )
}

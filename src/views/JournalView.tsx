import { Moon, Pencil, Plus, Sun } from 'lucide-react'
import { useState } from 'react'
import { blankSleep, SleepForm } from '../components/SleepForm'
import { byStart, dayOf, sleptMinutes } from '../engine/days'
import { useNow } from '../lib/hooks'
import { clock, dayName, dur, MIN, plural } from '../lib/time'
import { useStore } from '../storage/store'
import type { Sleep } from '../types'

function Entry({ s, now, onEdit }: { s: Sleep; now: number; onEdit: () => void }) {
  const Icon = s.kind === 'nap' ? Sun : Moon
  return (
    <li>
      <button onClick={onEdit} className="grid w-full grid-cols-[1.5rem_minmax(0,1fr)_1.25rem] items-start gap-3 px-4 py-3 text-left hover:bg-soft">
        <Icon size={20} className={`mt-0.5 ${s.kind === 'nap' ? 'text-day' : 'text-night'}`} aria-hidden />
        <span className="grid gap-0.5">
          <span className="flex flex-wrap justify-between gap-x-3">
            <span><span className="font-semibold tabular-nums">{clock(s.start)}–{s.end ? clock(s.end) : 'trwa'}</span> {s.kind === 'nap' ? 'Drzemka' : 'Sen nocny'}</span>
            <span className="tabular-nums">{dur(sleptMinutes(s, now))}</span>
          </span>
          {s.wakings.map((w) => (
            <span key={w.id} className="text-sm text-mute">
              {w.feeding ? 'Karmienie' : 'Pobudka'} {clock(w.start)}{w.end ? `, ${dur((w.end - w.start) / MIN)}` : ', trwa'}
            </span>
          ))}
          {s.note && <span className="text-sm text-mute">{s.note}</span>}
        </span>
        <Pencil size={18} className="mt-1 text-mute" aria-label="Edytuj" />
      </button>
    </li>
  )
}

export function JournalView() {
  const { sleeps } = useStore()
  const now = useNow()
  const [shown, setShown] = useState(14)
  const [edit, setEdit] = useState<{ sleep: Sleep; isNew: boolean } | null>(null)

  const days = new Map<string, Sleep[]>()
  for (const s of [...sleeps].sort(byStart).reverse()) days.set(dayOf(s), [...(days.get(dayOf(s)) ?? []), s])
  const list = [...days]

  return (
    <div className="grid max-w-3xl gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Dziennik</h1>
        <button className="btn btn-main" onClick={() => setEdit({ sleep: blankSleep(Date.now()), isNew: true })}><Plus size={20} aria-hidden />Dodaj wpis</button>
      </div>
      {!list.length && <p className="card">Nie ma jeszcze wpisów. Dodaj ostatni sen, a plan dnia pojawi się od razu.</p>}
      {list.slice(0, shown).map(([key, items]) => {
        const naps = items.filter((s) => s.kind === 'nap')
        const total = naps.reduce((sum, s) => sum + sleptMinutes(s, now), 0)
        return (
          <section key={key} className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
              <h2 className="font-semibold first-letter:uppercase">{dayName(key)}</h2>
              <span className="text-sm text-mute">{naps.length} {plural(naps.length, 'drzemka', 'drzemki', 'drzemek')}, {dur(total)} w dzień</span>
            </div>
            <ul className="card divide-y divide-line overflow-hidden p-0!">
              {items.map((s) => <Entry key={s.id} s={s} now={now} onEdit={() => setEdit({ sleep: s, isNew: false })} />)}
            </ul>
          </section>
        )
      })}
      {list.length > shown && <button className="btn" onClick={() => setShown((n) => n + 14)}>Pokaż starsze</button>}
      {edit && <SleepForm key={edit.sleep.id} {...edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

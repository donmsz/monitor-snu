import { Baby, Moon, MoonStar, Pencil, Sun, Sunrise } from 'lucide-react'
import { useState } from 'react'
import type { Advice } from '../engine/recommend'
import { changeKind, endSleep, endWaking, startSleep, startWaking } from '../lib/actions'
import { HOUR, MIN } from '../lib/time'
import { changeSleeps } from '../storage/store'
import type { Sleep } from '../types'

const OFFSETS = [0, 5, 10, 20]
type Item = { label: string; done: string; icon: typeof Sun; run: (s: Sleep[], at: number, now: number) => Sleep[] }

const NAP: Item = { label: 'Start drzemki', done: 'Zapisano zaśnięcie', icon: Sun, run: (s, at, now) => startSleep(s, 'nap', at, now) }
const NIGHT: Item = { label: 'Rozpocznij noc', done: 'Zapisano początek nocy', icon: Moon, run: (s, at, now) => startSleep(s, 'night', at, now) }
const NAP_END: Item = { label: 'Koniec drzemki', done: 'Zapisano pobudkę', icon: Sunrise, run: endSleep }
const MORNING: Item = { label: 'Pobudka poranna', done: 'Zapisano pobudkę poranną', icon: Sunrise, run: endSleep }
const WAKING: Item = { label: 'Nocna pobudka', done: 'Zapisano nocną pobudkę', icon: MoonStar, run: (s, at, now) => startWaking(s, at, false, now) }
const FEEDING: Item = { label: 'Karmienie', done: 'Zapisano karmienie', icon: Baby, run: (s, at, now) => startWaking(s, at, true, now) }
const AGAIN: Item = { label: 'Zasnęło ponownie', done: 'Zapisano zaśnięcie', icon: Moon, run: endWaking }

/** Pierwszy przycisk jest wyróżniony: to najbardziej prawdopodobna akcja. */
function choose(a: Advice, now: number): Item[] {
  const s = a.status
  switch (s.type) {
    case 'nap':
      return s.maybeNight
        ? [NAP_END, { label: 'To już noc', done: 'Zmieniono na sen nocny', icon: Moon, run: (all, _, t) => changeKind(all, s.sleep.id, 'night', t) }]
        : [NAP_END]
    case 'night':
      return a.night && now > a.night.morning - 1.5 * HOUR ? [MORNING, WAKING, FEEDING] : [WAKING, FEEDING, MORNING]
    case 'night-waking':
      return [AGAIN, MORNING]
    case 'awake':
      return s.next === 'nap' ? [NAP, NIGHT] : [NIGHT, NAP]
    default: {
      const h = new Date(now).getHours()
      return h >= 18 || h < 5 ? [NIGHT, NAP] : [NAP, NIGHT]
    }
  }
}

export function Actions({ advice, now, onAdd }: { advice: Advice; now: number; onAdd: () => void }) {
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')
  const items = choose(advice, now)

  const run = (item: Item) => {
    const t = Date.now()
    try {
      changeSleeps(item.done, (s) => item.run(s, t - offset * MIN, t))
      setError('')
      setOffset(0)
      navigator.vibrate?.(30)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section aria-label="Zapisz" className="fixed inset-x-0 bottom-[calc(3.75rem+1px+env(safe-area-inset-bottom))] z-10 grid gap-2 border-t border-line bg-bg px-4 pt-2 pb-3 md:static md:border-0 md:p-0">
      {error && <p role="alert" className="rounded-xl bg-bad-bg px-3 py-2 text-sm text-bad">{error}</p>}
      <div className="flex gap-1.5">
        <fieldset className="grid min-w-0 flex-1 grid-cols-4 gap-1.5">
          <legend className="sr-only">Ile minut temu?</legend>
          {OFFSETS.map((o) => (
            <label key={o} className="chip px-0! text-[.82rem]!">
              <input type="radio" name="offset" className="sr-only" checked={offset === o} onChange={() => { setOffset(o); setError('') }} />
              {o ? <><span aria-hidden>−{o} min</span><span className="sr-only">{o} min temu</span></> : 'Teraz'}
            </label>
          ))}
        </fieldset>
        <button className="chip w-11 shrink-0 px-0! text-accent! md:w-auto md:gap-1.5 md:px-3!" onClick={onAdd} aria-label="Dodaj wpis wstecz">
          <Pencil size={18} aria-hidden /><span className="hidden md:inline">Wstecz</span>
        </button>
      </div>
      <div className={`grid gap-2 ${items.length > 1 ? 'grid-cols-2' : ''}`}>
        {items.map((item, i) => (
          <button key={item.label} onClick={() => run(item)} className={`btn btn-big px-2! ${i === 0 ? 'btn-main' : ''} ${items.length === 3 && i === 0 ? 'col-span-2' : ''}`}>
            <item.icon size={22} className="shrink-0" aria-hidden />{item.label}
          </button>
        ))}
      </div>
    </section>
  )
}

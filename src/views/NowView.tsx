import { Check, Moon, Sun } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Actions } from '../components/Actions'
import { blankSleep, SleepForm } from '../components/SleepForm'
import { Why } from '../components/Why'
import type { Learned } from '../engine/learn'
import { advise, headline, type Advice } from '../engine/recommend'
import { useModel, useNow } from '../lib/hooks'
import { about, clock, dur, MIN, plural, round5 } from '../lib/time'
import { loadDemo, useStore } from '../storage/store'

function Welcome() {
  return (
    <section className="card grid gap-3">
      <p>Zapisz pierwsze zaśnięcie albo pobudkę. Dopóki wpisów jest mało, podpowiedzi korzystają z wartości z Ustawień.</p>
      <div className="flex flex-wrap gap-2">
        <a className="btn" href="#ustawienia">Dopasuj ustawienia</a>
        <button className="btn" onClick={loadDemo}>Wczytaj dane przykładowe</button>
      </div>
    </section>
  )
}

function StatusCard({ a, now }: { a: Advice; now: number }) {
  const { title, detail } = headline(a, now)
  const s = a.status
  // Pasek: ile okna czuwania albo snu już minęło.
  const span: [number, number] | null =
    s.type === 'awake' ? [s.since, s.best]
    : s.type === 'nap' && !s.forgotten ? [s.sleep.start, a.naps[0]!.wakeBy]
    : s.type === 'night' && !s.forgotten ? [s.sleep.start, a.night!.morning]
    : null
  const part = span ? Math.min(1, Math.max(0, (now - span[0]) / (span[1] - span[0]))) : 0
  const reasons =
    s.type === 'awake' ? a.why.when : s.type === 'nap' ? [...a.why.length, ...a.why.wake] : s.type === 'night' ? [...a.why.night, ...a.why.wake] : []
  return (
    <section className="card grid gap-3 p-5!">
      <div aria-live="polite" className="grid gap-2">
        <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">{title}</h1>
        <p className="text-lg">{detail}</p>
      </div>
      {span && (
        <div className="grid gap-1">
          <div className="h-2.5 overflow-hidden rounded-full bg-soft" aria-hidden>
            <div className={`h-full rounded-full ${s.type === 'awake' ? 'bg-accent' : s.type === 'nap' ? 'bg-day' : 'bg-night'}`} style={{ width: `${part * 100}%` }} />
          </div>
          <div className="flex justify-between text-sm text-mute tabular-nums"><span>{clock(span[0])}</span><span>ok. {about(span[1])}</span></div>
        </div>
      )}
      <Why reasons={reasons} />
    </section>
  )
}

function Row({ icon, time, title, detail, muted }: { icon: ReactNode; time: string; title: string; detail?: string; muted?: boolean }) {
  return (
    <li className={`grid grid-cols-[1.5rem_7rem_minmax(0,1fr)] items-start gap-2 py-2.5 ${muted ? 'text-mute' : ''}`}>
      <span className="pt-0.5" aria-hidden>{icon}</span>
      <span className="text-[.95rem] font-semibold tracking-tight whitespace-nowrap tabular-nums">{time}</span>
      <span>{title}{detail && <span className="block text-sm text-mute">{detail}</span>}</span>
    </li>
  )
}

function PlanCard({ a, learned, now }: { a: Advice; learned: Learned; now: number }) {
  const n = a.night
  if (!n) return null
  const isNight = a.status.type === 'night' || a.status.type === 'night-waking'
  const napping = a.status.type === 'nap'
  const pct = (x: number) => `${Math.min(100, (x / Math.max(a.dayTarget, a.dayForecast)) * 100)}%`
  return (
    <section className="card grid gap-4">
      <h2 className="text-xl font-semibold">Dzisiejszy plan i bilans</h2>
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-sm text-mute">Sen w dzień</dt>
          <dd className="text-xl font-semibold whitespace-nowrap sm:text-2xl">{dur(a.daySoFar)}</dd>
          <dd className="text-sm text-mute">z ok. {dur(round5(a.dayTarget))}</dd>
        </div>
        <div>
          <dt className="text-sm text-mute">Prognoza nocy</dt>
          <dd className="text-xl font-semibold whitespace-nowrap sm:text-2xl">{dur(round5(n.sleep))}</dd>
          <dd className="text-sm text-mute">cel ok. {dur(round5(n.goal))}</dd>
        </div>
      </dl>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-soft" aria-hidden>
        <div className="h-full rounded-full bg-day" style={{ width: pct(a.daySoFar) }} />
      </div>
      <ol className="divide-y divide-line">
        {a.done.map((s) => (
          <Row key={s.id} muted icon={<Check size={20} />} time={`${clock(s.start)}–${clock(s.end!)}`} title={`Drzemka, ${dur((s.end! - s.start) / MIN)}`} />
        ))}
        {a.naps.map((p, i) => {
          const current = napping && i === 0
          return (
            <Row
              key={i} icon={<Sun size={20} className="text-day" />} time={current ? `od ${clock(p.start)}` : `ok. ${about(p.start)}`}
              title={`${current ? 'Trwa drzemka' : 'Drzemka'}, ${p.range[0]}–${p.range[1]} min`}
              detail={`Wybudzenie najpóźniej ok. ${about(p.wakeBy)}`}
            />
          )
        })}
        <Row
          icon={<Moon size={20} className="text-night" />} time={isNight ? `od ${clock(n.start)}` : `ok. ${about(n.start)}`}
          title={`Noc, ${dur(n.range[0])} – ${dur(n.range[1])} snu`}
          detail={`Pobudka ok. ${about(Math.max(n.morning, now))}, najpóźniej ok. ${about(n.wakeBy)}`}
        />
      </ol>
      <div>
        {!napping && <Why title="Skąd długość drzemki?" reasons={[...a.why.length, ...a.why.wake.slice(0, a.naps.length ? 2 : 0)]} />}
        {!isNight && <Why title="Skąd prognoza nocy?" reasons={a.why.night} />}
      </div>
      {learned.trends.filter((t) => t.id.startsWith('naps')).map((t) => <p key={t.id} className="rounded-xl bg-soft p-3">{t.text}</p>)}
      <p className="text-sm text-mute">
        {learned.completeDays
          ? `Podpowiedzi opierają się w ${Math.round(learned.trust * 100)}% na danych dziecka (${learned.completeDays} ${plural(learned.completeDays, 'pełna doba', 'pełne doby', 'pełnych dób')}).`
          : 'Podpowiedzi opierają się na razie głównie na profilu dla wieku.'}
      </p>
    </section>
  )
}

export function NowView() {
  const { sleeps, settings } = useStore()
  const now = useNow()
  const { learned } = useModel(now)
  const [adding, setAdding] = useState(false)
  const a = advise(sleeps, learned, now, settings.maxNap)
  const title = headline(a, now).title
  useEffect(() => { document.title = sleeps.length ? `${title} – Rytm Snu` : 'Rytm Snu' }, [title, sleeps.length])

  return (
    <>
      <div className="grid items-start gap-4 pb-48 md:pb-0 lg:grid-cols-2">
        <div className="grid gap-4">
          <StatusCard a={a} now={now} />
          <Actions advice={a} now={now} onAdd={() => setAdding(true)} />
          {!sleeps.length && <Welcome />}
        </div>
        <div className="grid gap-4">
          <PlanCard a={a} learned={learned} now={now} />
          <p className="px-1 text-sm text-mute">To narzędzie pomocnicze, a nie porada medyczna. Obserwuj dziecko, a z wątpliwościami idź do pediatry.</p>
        </div>
      </div>
      {adding && <SleepForm sleep={blankSleep(Date.now())} isNew onClose={() => setAdding(false)} />}
    </>
  )
}

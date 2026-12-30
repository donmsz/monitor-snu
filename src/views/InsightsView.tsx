import { useMemo, useState } from 'react'
import { LearningChart, RhythmChart, TotalsChart, WindowsChart } from '../components/charts'
import { learningHistory, type Learned, type Param } from '../engine/learn'
import { useModel, useNow } from '../lib/hooks'
import { dateKey, dur, minuteClock } from '../lib/time'
import { useStore } from '../storage/store'

type Format = 'dur' | 'clock' | 'count'
const show = (v: number, f: Format) => (f === 'dur' ? dur(v) : f === 'clock' ? minuteClock(v) : v.toFixed(1).replace('.', ','))

const PARAMS: { id: string; label: string; format: Format; pick: (l: Learned) => Param }[] = [
  { id: 'first', label: 'Pierwsze okno czuwania', format: 'dur', pick: (l) => l.window(0) },
  { id: 'bed', label: 'Okno czuwania przed nocą', format: 'dur', pick: (l) => l.bedWindow },
  { id: 'nap', label: 'Długość drzemki', format: 'dur', pick: (l) => l.napLength },
  { id: 'naps', label: 'Liczba drzemek', format: 'count', pick: (l) => l.naps },
  { id: 'day', label: 'Sen w dzień', format: 'dur', pick: (l) => l.daySleep },
  { id: 'night', label: 'Sen w nocy', format: 'dur', pick: (l) => l.nightSleep },
  { id: 'bedtime', label: 'Pora zasypiania', format: 'clock', pick: (l) => l.bedtime },
  { id: 'morning', label: 'Pora porannej pobudki', format: 'clock', pick: (l) => l.morning },
]

export function InsightsView() {
  const { sleeps, settings } = useStore()
  const now = useNow()
  const { base, learned } = useModel(now)
  const [id, setId] = useState('first')
  const param = PARAMS.find((p) => p.id === id)!
  const today = dateKey(now)
  const history = useMemo(() => learningHistory(sleeps, base, Date.now(), settings.learnFrom), [sleeps, base.bedtime, settings, today])
  const complete = learned.days.filter((d) => d.complete).slice(-14)
  const slots = [
    ...learned.windows.map((p, i) => ({ label: `Przed drzemką ${i + 1}`, p })),
    { label: 'Przed nocą', p: learned.bedWindow },
  ]

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Wnioski</h1>
      {!sleeps.length && <p className="card">Wykresy pojawią się po pierwszych wpisach. Profil, od którego zaczyna model, dopasujesz w Ustawieniach.</p>}
      {learned.trends.length > 0 && (
        <section className="card grid gap-2">
          <h2 className="text-lg font-semibold">Co się zmienia</h2>
          {learned.trends.map((t) => <p key={t.id}>{t.text}</p>)}
        </section>
      )}
      {sleeps.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <RhythmChart sleeps={sleeps} now={now} />
          {complete.length > 0 && <TotalsChart days={complete} />}
          <WindowsChart rows={slots} />
          {history.length > 0 && (
            <LearningChart
              title="Jak uczył się model" format={param.format} base={param.pick(learned).base}
              points={history.map((h) => ({ key: h.key, value: param.pick(h.learned).value }))}
              control={
                <select className="field" aria-label="Parametr" value={id} onChange={(e) => setId(e.target.value)}>
                  {PARAMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              }
            />
          )}
        </div>
      )}
      <section className="card grid gap-3">
        <div>
          <h2 className="text-lg font-semibold">Wyuczone parametry</h2>
          <p className="text-sm text-mute">Wartość używana to profil bazowy przesunięty w stronę średniej dziecka. Udział pokazuje, jak mocno.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-120 text-left text-sm tabular-nums">
            <thead><tr>{['Parametr', 'Używana', 'Profil', 'Dziecko', 'Udział danych'].map((h) => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {PARAMS.map(({ id: k, label, format, pick }) => {
                const p = pick(learned)
                return (
                  <tr key={k} className="border-t border-line">
                    <th scope="row" className="py-2 pr-3 font-normal">{label}</th>
                    <td className="py-2 pr-3 font-semibold">{show(p.value, format)}</td>
                    <td className="py-2 pr-3">{show(p.base, format)}</td>
                    <td className="py-2 pr-3">{p.own === null ? 'brak' : show(p.own, format)}</td>
                    <td className="py-2 pr-3">{Math.round(p.trust * 100)}%</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="card grid justify-items-start gap-3">
        <h2 className="text-lg font-semibold">Profil bazowy i nauka</h2>
        <p>Wartości, od których zaczyna model, zmienisz w Ustawieniach. Im więcej wpisów, tym mniejszy mają wpływ.</p>
        <a className="btn" href="#ustawienia">Otwórz ustawienia dziecka</a>
      </section>
    </div>
  )
}

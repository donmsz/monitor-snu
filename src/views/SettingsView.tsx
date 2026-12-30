import { Download, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { ProfileFields } from '../components/Profile'
import { clock, dateKey, dayName, plural } from '../lib/time'
import { emptyState, parseState } from '../storage/parse'
import { changeSettings, leaveDemo, loadDemo, replaceAll, useStore, useSync } from '../storage/store'
import type { AppState } from '../types'

const THEMES = [['auto', 'Auto'], ['light', 'Jasny'], ['dark', 'Nocny']] as const

export function SettingsView() {
  const state = useStore()
  const sync = useSync()
  const file = useRef<HTMLInputElement>(null)
  const [theme, setTheme] = useState(() => window.rytmTheme.get())
  const [pending, setPending] = useState<AppState | null>(null)
  const [wipe, setWipe] = useState(false)
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const count = (n: number) => `${n} ${plural(n, 'wpis', 'wpisy', 'wpisów')}`

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `rytm-snu-${dateKey(Date.now())}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const read = async (f: File | undefined) => {
    if (!f) return
    try {
      setPending(parseState(JSON.parse(await f.text())))
      setMessage(null)
    } catch (e) {
      setMessage({ bad: true, text: e instanceof SyntaxError ? 'Ten plik nie jest kopią dziennika.' : (e as Error).message })
    }
  }

  return (
    <div className="grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold">Ustawienia</h1>
      <section className="card grid gap-4">
        <h2 className="text-lg font-semibold">Dziecko i zwykły rytm</h2>
        <ProfileFields value={state.settings} onChange={changeSettings} />
        <p className="text-sm text-mute">To punkt startowy. Im więcej wpisów, tym bardziej podpowiedzi opierają się na danych dziecka.</p>
      </section>
      <section className="card grid gap-3">
        <h2 className="text-lg font-semibold">Nauka rytmu</h2>
        <p>
          {state.settings.learnFrom === null
            ? 'Możesz zacząć naukę od nowa, np. po chorobie albo podróży. Wpisy zostają w dzienniku.'
            : `Model uczy się tylko z wpisów po ${dayName(dateKey(state.settings.learnFrom))}, ${clock(state.settings.learnFrom)}.`}
        </p>
        {state.settings.learnFrom === null
          ? <button className="btn justify-self-start" onClick={() => changeSettings({ learnFrom: Date.now() })}>Zacznij naukę od nowa</button>
          : <button className="btn justify-self-start" onClick={() => changeSettings({ learnFrom: null })}>Ucz się znów z całej historii</button>}
      </section>
      <section className="card grid gap-3">
        <h2 className="text-lg font-semibold">Wygląd</h2>
        <fieldset className="grid grid-cols-3 gap-2">
          <legend className="sr-only">Motyw</legend>
          {THEMES.map(([v, label]) => (
            <label key={v} className="chip min-h-11! px-1!">
              <input type="radio" name="theme" className="sr-only" checked={theme === v} onChange={() => { window.rytmTheme.set(v); setTheme(v) }} />{label}
            </label>
          ))}
        </fieldset>
        <p className="text-sm text-mute">Auto włącza ciemne barwy między 19:00 a 7:00 oraz wtedy, gdy ma je telefon.</p>
      </section>

      <section className="card grid gap-3">
        <h2 className="text-lg font-semibold">Zapis i kopia</h2>
        <p>Dziennik jest na domowym serwerze i jest wspólny dla wszystkich urządzeń, na których otworzysz aplikację. Bez sieci wpisy czekają na urządzeniu.</p>
        <p className="font-semibold">{{ connecting: 'Łączę z serwerem', saved: 'Wszystko zapisane na serwerze', offline: 'Brak połączenia z serwerem', login: 'Zaloguj się ponownie', error: 'Serwer nie przyjął danych' }[sync.state]}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-main" onClick={download} disabled={state.demo || !state.sleeps.length}><Download size={18} aria-hidden />Pobierz kopię</button>
          <button className="btn" onClick={() => file.current?.click()}><Upload size={18} aria-hidden />Wczytaj kopię</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} />
        </div>
        {pending && (
          <div className="grid gap-2 rounded-xl bg-warm-bg p-3 text-warm">
            <p>Kopia ma {count(pending.sleeps.length)}. Zastąpi cały dziennik, na wszystkich urządzeniach.</p>
            <div className="flex gap-2">
              <button className="btn btn-main" onClick={() => { replaceAll(pending); setPending(null); setMessage({ text: 'Wczytano kopię.' }) }}>Zastąp dziennik</button>
              <button className="btn text-ink" onClick={() => setPending(null)}>Anuluj</button>
            </div>
          </div>
        )}
        {message && <p role="status" className={message.bad ? 'rounded-xl bg-bad-bg p-3 text-bad' : ''}>{message.text}</p>}
      </section>

      <section className="card grid gap-3">
        <h2 className="text-lg font-semibold">Dane przykładowe</h2>
        <p>7 dni zmyślonego dziecka w wieku 4 miesięcy, do wypróbowania aplikacji. Twój dziennik pozostaje nietknięty.</p>
        {state.demo
          ? <button className="btn justify-self-start" onClick={() => void leaveDemo()}>Przejdź do własnego dziennika</button>
          : <button className="btn justify-self-start" onClick={loadDemo}>Wczytaj przykładowe dane z 7 dni (4 msc)</button>}
      </section>

      {!state.demo && state.sleeps.length > 0 && (
        <section className="card grid gap-3">
          <h2 className="text-lg font-semibold">Start od zera</h2>
          <p>Usuwa {count(state.sleeps.length)} i ustawienia modelu z serwera i wszystkich urządzeń.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-bad" onClick={() => { if (!wipe) return setWipe(true); replaceAll(emptyState()); setWipe(false) }}>{wipe ? 'Na pewno usuń wszystko' : 'Usuń wszystkie dane'}</button>
            {wipe && <button className="btn" onClick={() => setWipe(false)}>Anuluj</button>}
          </div>
        </section>
      )}

      <section className="card grid gap-2">
        <h2 className="text-lg font-semibold">O podpowiedziach</h2>
        <p>Rytm Snu to narzędzie pomocnicze, a nie porada medyczna. Nie ocenia zdrowia dziecka. Gdy niepokoi Cię sen, oddech, jedzenie albo trudności z dobudzeniem dziecka, skontaktuj się z lekarzem. W nagłym wypadku dzwoń pod 112.</p>
        <p className="text-sm text-mute">
          Suma snu w profilu bazowym mieści się w <a className="text-accent underline" href="https://aasm.org/advocacy/position-statements/child-sleep-duration-health-advisory/" rel="noreferrer" target="_blank">zaleceniu AASM</a>: 12–16 h na dobę od 4. do 12. miesiąca. Okna czuwania to orientacyjne wartości z poradników.
        </p>
      </section>
    </div>
  )
}

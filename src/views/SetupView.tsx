import { useState } from 'react'
import { ProfileFields } from '../components/Profile'
import { changeSettings, loadDemo, useStore } from '../storage/store'
import type { Settings } from '../types'

/** Pierwsze uruchomienie. */
export function SetupView() {
  const { settings } = useStore()
  const [draft, setDraft] = useState<Settings>(settings)
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-6 pb-12">
      <div>
        <h1 className="text-2xl font-semibold">Ustaw aplikację pod swoje dziecko</h1>
        <p className="mt-1 text-mute">Zapisuj zaśnięcia i pobudki, a aplikacja pozna rytm dziecka. Na początku korzysta z wartości poniżej. Wszystko zmienisz później w Ustawieniach.</p>
      </div>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          changeSettings({ ...draft, configured: true })
          location.hash = 'teraz'
        }}
      >
        <section className="card"><ProfileFields value={draft} onChange={(p) => setDraft((d) => ({ ...d, ...p }))} /></section>
        <button className="btn btn-main btn-big" disabled={!draft.birthDate}>Zacznij</button>
        {!draft.birthDate && <p className="text-sm text-mute">Podaj datę urodzenia, żeby zacząć.</p>}
      </form>
      <button className="btn" onClick={loadDemo}>Najpierw obejrzyj na danych przykładowych</button>
      <p className="text-sm text-mute">To narzędzie pomocnicze, a nie porada medyczna. Obserwuj dziecko, a z wątpliwościami idź do pediatry.</p>
    </main>
  )
}

import { BookOpenText, ChartNoAxesColumn, Clock, Settings, Undo2 } from 'lucide-react'
import { useEffect } from 'react'
import { useHash } from './lib/hooks'
import { clearSkipped } from './storage/sync'
import { clearUndo, leaveDemo, undoLast, useSaveFailed, useStore, useSync, useUndo } from './storage/store'
import { InsightsView } from './views/InsightsView'
import { JournalView } from './views/JournalView'
import { NowView } from './views/NowView'
import { SettingsView } from './views/SettingsView'
import { SetupView } from './views/SetupView'

const VIEWS = [
  { id: 'teraz', label: 'Teraz', icon: Clock, view: NowView },
  { id: 'dziennik', label: 'Dziennik', icon: BookOpenText, view: JournalView },
  { id: 'wnioski', label: 'Wnioski', icon: ChartNoAxesColumn, view: InsightsView },
  { id: 'ustawienia', label: 'Ustawienia', icon: Settings, view: SettingsView },
]

function SyncNotice() {
  const { state, skipped } = useSync()
  const text =
    state === 'offline' ? 'Brak połączenia z serwerem. Wpisy zostają na tym urządzeniu i wyślą się same.'
    : state === 'error' ? 'Serwer nie przyjął danych. Wpisy są na tym urządzeniu; odśwież stronę, a jeśli to nie pomoże, pobierz kopię.'
    : state === 'login' ? 'Sesja wygasła. Wpisy zostają na tym urządzeniu do ponownego zalogowania.'
    : null
  const box = 'mb-4 flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-warm-bg px-4 py-2.5 text-warm'
  return (
    <div role="status">
      {text && (
        <div className={box}>
          <span>{text}</span>
          {state === 'login' && <button className="min-h-11 font-semibold underline underline-offset-4" onClick={() => location.reload()}>Zaloguj ponownie</button>}
        </div>
      )}
      {skipped.length > 0 && (
        <div className={box}>
          <span>Pominięto wpis z tego urządzenia ({skipped.join(', ')}), bo inny telefon zapisał już sen o tej porze.</span>
          <button className="min-h-11 font-semibold underline underline-offset-4" onClick={clearSkipped}>Rozumiem</button>
        </div>
      )}
    </div>
  )
}

function UndoToast() {
  const undo = useUndo()
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(clearUndo, 10_000)
    return () => clearTimeout(t)
  }, [undo])
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(.5rem+env(safe-area-inset-top))] z-20 flex justify-center px-4">
      {undo && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-card py-1 pr-1 pl-4 shadow-lg">
          <span>{undo.label}</span>
          <button className="link px-3" onClick={undoLast}><Undo2 size={18} aria-hidden />Cofnij</button>
        </div>
      )}
    </div>
  )
}

export function App() {
  const hash = useHash()
  const { demo, settings } = useStore()
  const sync = useSync()
  const saveFailed = useSaveFailed()
  const current = VIEWS.find((v) => v.id === hash) ?? VIEWS[0]!
  const View = current.view

  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${current.label} – Rytm Snu`
  }, [current])
  useEffect(() => {
    const t = setInterval(() => window.rytmTheme.apply(), 60_000)
    return () => clearInterval(t)
  }, [])

  const link = (v: (typeof VIEWS)[number]) => ({
    href: `#${v.id}`,
    'aria-current': v === current ? ('page' as const) : undefined,
  })

  // Dopóki serwer nie odpowie, dziennik może już na nim być.
  if (!demo && !settings.configured && sync.state === 'connecting') return <p role="status" className="p-6 text-mute">Łączę z serwerem…</p>
  if (!demo && !settings.configured && sync.state !== 'login') return <SetupView />

  return (
    <div className="mx-auto max-w-6xl md:grid md:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label="Główne" className="sticky top-0 hidden h-dvh flex-col gap-1 p-4 pt-8 md:flex">
        <span className="mb-4 px-3 text-lg font-semibold">Rytm Snu</span>
        {VIEWS.map((v) => (
          <a key={v.id} {...link(v)} className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-mute hover:text-ink aria-[current]:bg-soft aria-[current]:font-semibold aria-[current]:text-ink">
            <v.icon size={20} className="shrink-0" aria-hidden />
            {v.label}
          </a>
        ))}
      </nav>

      <main className="min-w-0 px-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-24 md:px-6 md:pt-8 md:pb-12">
        {saveFailed && (
          <p role="alert" className="mb-4 rounded-xl bg-bad-bg p-3 text-bad">
            Przeglądarka nie pozwala zapisać zmian. Pobierz kopię w Ustawieniach, zanim zamkniesz kartę.
          </p>
        )}
        {!demo && <SyncNotice />}
        {demo && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-warm-bg px-4 py-1.5 text-warm">
            <span>To dane przykładowe.</span>
            <button className="min-h-11 font-semibold underline underline-offset-4" onClick={() => void leaveDemo()}>Przejdź do własnego dziennika</button>
          </div>
        )}
        <View />
      </main>
      <UndoToast />

      <nav aria-label="Główne" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {VIEWS.map((v) => (
          <a key={v.id} {...link(v)} className="flex h-15 flex-col items-center justify-center gap-0.5 text-xs text-mute aria-[current]:font-semibold aria-[current]:text-accent">
            <v.icon size={22} aria-hidden />
            {v.label}
          </a>
        ))}
      </nav>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { resolveBase } from '../engine/baseline'
import { learn } from '../engine/learn'
import { useStore } from '../storage/store'

/** Bieżąca chwila; odświeża się co 15 s i po powrocie do karty. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    document.addEventListener('visibilitychange', tick)
    const t = setInterval(tick, 15_000)
    return () => {
      document.removeEventListener('visibilitychange', tick)
      clearInterval(t)
    }
  }, [])
  // Wpis zapisany między tyknięciami nie może wyjść w przyszłości.
  return Math.max(now, useLatestEvent())
}
function useLatestEvent() {
  const { sleeps } = useStore()
  return useMemo(() => {
    const last = sleeps.at(-1)
    const t = last ? Math.max(last.start, last.end ?? 0, ...last.wakings.map((w) => w.end ?? w.start)) : 0
    return Math.min(t, Date.now())
  }, [sleeps])
}

export function useModel(now: number) {
  const { sleeps, settings } = useStore()
  const minute = Math.floor(now / 60_000)
  return useMemo(() => {
    const base = resolveBase(settings, now)
    return { base, learned: learn(sleeps, base, now, settings.learnFrom) }
    // Model liczymy raz na minutę, nie przy każdym tyknięciu.
  }, [sleeps, settings, minute])
}

const subHash = (l: () => void) => {
  window.addEventListener('hashchange', l)
  return () => window.removeEventListener('hashchange', l)
}
export const useHash = () => useSyncExternalStore(subHash, () => location.hash.slice(1))

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const o = new ResizeObserver(([e]) => setWidth(Math.floor(e!.contentRect.width)))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [])
  return [ref, width] as const
}

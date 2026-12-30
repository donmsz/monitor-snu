import { useSyncExternalStore } from 'react'
import { demoState } from '../lib/demo'
import type { AppState, Settings, Sleep } from '../types'
import { emptyState } from './parse'
import type { Repository } from './repository'
import { getSyncStatus, SyncRepository, watchSync } from './sync'

let repo: Repository
let state: AppState = emptyState()
let saveFailed = false
/** Stan sprzed ostatniej zmiany wpisów, do „Cofnij”. */
let undo: { sleeps: Sleep[]; label: string } | null = null

const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

async function reload() {
  state = (await repo.load()) ?? emptyState()
  undo = null
  emit()
}

export async function initStore(r: Repository = new SyncRepository()) {
  repo = r
  await reload().catch(() => { saveFailed = true })
  repo.subscribe(() => void reload())
}

export function setState(next: AppState) {
  state = next
  emit()
  repo.save(next).then(
    () => { if (saveFailed) { saveFailed = false; emit() } },
    () => { saveFailed = true; emit() },
  )
}

/** Zmienia wpisy i zapamiętuje poprzednie. Błędy walidacji przechodzą do wywołującego. */
export function changeSleeps(label: string, change: (sleeps: Sleep[]) => Sleep[]) {
  const next = change(state.sleeps)
  undo = { sleeps: state.sleeps, label }
  setState({ ...state, sleeps: next })
}
export function undoLast() {
  if (!undo) return
  const { sleeps } = undo
  undo = null
  setState({ ...state, sleeps })
}
export function clearUndo() {
  undo = null
  emit()
}
export const changeSettings = (patch: Partial<Settings>) =>
  setState({ ...state, settings: { ...state.settings, ...patch } })

export function loadDemo() {
  undo = null
  setState(demoState(Date.now()))
}
export async function leaveDemo() {
  await repo.dropDemo()
  await reload()
}
export function replaceAll(next: AppState) {
  undo = null
  setState({ ...next, demo: false })
  void repo.dropDemo()
}

export const useStore = () => useSyncExternalStore(subscribe, () => state)
export const useSaveFailed = () => useSyncExternalStore(subscribe, () => saveFailed)
export const useSync = () => useSyncExternalStore(watchSync, getSyncStatus)
export const useUndo = () => useSyncExternalStore(subscribe, () => undo)

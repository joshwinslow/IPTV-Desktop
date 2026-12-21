import { useSyncExternalStore } from 'react'
import type { UpdateState } from '../../../shared/types'

// Mirrors the main process's updater state. Seeded with one IPC read, then
// kept current by pushed events, so every consumer (sidebar indicator,
// Settings card) shares one subscription.

export type { UpdateState }

export const RELEASES_URL = 'https://github.com/joshwinslow/IPTV-Desktop/releases/latest'

let current: UpdateState = { status: 'unsupported' }
const listeners = new Set<() => void>()
let started = false

function set(next: UpdateState): void {
  current = next
  listeners.forEach((l) => l())
}

function start(): void {
  if (started) return
  started = true
  window.api.onUpdateState(set)
  window.api
    .getUpdateState()
    .then(set)
    .catch(() => {})
}

function subscribe(listener: () => void): () => void {
  start()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribe, () => current)
}

export function checkForUpdates(): void {
  window.api.checkForUpdates().catch(() => {})
}

export function installUpdate(): void {
  window.api.installUpdate().catch(() => {})
}

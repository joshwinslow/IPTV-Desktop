import { useSyncExternalStore } from 'react'
import type { TmdbKeyStatus, TmdbSaveResult } from '../../../shared/types'

// The TMDB key's state as main reports it (the key itself never reaches the
// renderer). One shared store, so the Settings card and, later, the
// Movies/Series mode switch read the same answer.

export type { TmdbKeyStatus, TmdbSaveResult }

// null = not loaded yet.
let current: TmdbKeyStatus | null = null
const listeners = new Set<() => void>()
let started = false

function set(next: TmdbKeyStatus): void {
  current = next
  listeners.forEach((l) => l())
}

function refresh(): Promise<void> {
  return window.api
    .getTmdbStatus()
    .then(set)
    .catch(() => {})
}

function subscribe(listener: () => void): () => void {
  if (!started) {
    started = true
    void refresh()
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTmdbStatus(): TmdbKeyStatus | null {
  return useSyncExternalStore(subscribe, () => current)
}

/** Validates the key with TMDB first; only a key TMDB accepts is saved. */
export async function saveTmdbKey(key: string): Promise<TmdbSaveResult> {
  const result = await window.api.saveTmdbKey(key)
  if (result.ok) await refresh()
  return result
}

export async function testTmdbKey(): Promise<void> {
  set(await window.api.testTmdbKey())
}

export async function clearTmdbKey(): Promise<void> {
  await window.api.clearTmdbKey()
  await refresh()
}

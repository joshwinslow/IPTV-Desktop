import { useSyncExternalStore } from 'react'
import { queryClient } from '@renderer/lib/queryClient'
import type { TmdbKeyStatus, TmdbSaveResult } from '../../../shared/types'

// The TMDB key's state as main reports it (the key itself never reaches the
// renderer). One shared store, so the Settings card and the Movies/Series
// TMDB tab read the same answer.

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

/** Re-reads the status from main, e.g. after a TMDB request failed (a 401
    there marks the key invalid, and the TMDB tab should then disappear). */
export const refreshTmdbStatus = refresh

/** The status, loading it first if needed. For route loaders, so the first
    render already knows whether to show the TMDB tab. */
export async function ensureTmdbStatus(): Promise<TmdbKeyStatus | null> {
  if (!current) {
    started = true
    await refresh()
  }
  return current
}

/** A key TMDB hasn't rejected. Unreachable doesn't count against it. */
export function isTmdbUsable(status: TmdbKeyStatus | null): boolean {
  return !!status && status.hasKey && status.valid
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
  // Main dropped its category cache with the key; drop the session's too.
  queryClient.removeQueries({ queryKey: ['tmdb'] })
  await refresh()
}

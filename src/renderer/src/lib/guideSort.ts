import { useSyncExternalStore } from 'react'
import type { Stream } from '@renderer/api/xtream-service'

// Same localStorage + useSyncExternalStore pattern as favorites.ts — a
// renderer-only preference shared by every Guide instance (categories,
// favorites, channel lists all render the same EPGViewer).
const STORAGE_KEY = 'iptv-desktop-guide-sort'

export type GuideSortMode = 'number' | 'alphabetical' | 'favorites'

function load(): GuideSortMode {
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw === 'alphabetical' || raw === 'favorites' ? raw : 'number'
}

let mode: GuideSortMode = load()
const listeners = new Set<() => void>()

export function getGuideSortMode(): GuideSortMode {
  return mode
}

export function setGuideSortMode(next: GuideSortMode): void {
  if (next === mode) return
  mode = next
  localStorage.setItem(STORAGE_KEY, next)
  listeners.forEach((listener) => listener())
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useGuideSortMode(): GuideSortMode {
  return useSyncExternalStore(subscribe, getGuideSortMode)
}

// Sorts a copy — never mutates the array the caller holds. `favoriteIds` only
// matters in 'favorites' mode, but is always taken so callers can memo on it
// unconditionally.
export function sortStreams(
  streams: Stream[],
  mode: GuideSortMode,
  favoriteIds: ReadonlySet<number>
): Stream[] {
  switch (mode) {
    case 'alphabetical':
      return [...streams].sort((a, b) => a.name.localeCompare(b.name))
    case 'favorites':
      return [...streams].sort((a, b) => {
        const rank = (s: Stream): number => (favoriteIds.has(s.stream_id) ? 0 : 1)
        return rank(a) - rank(b) || a.num - b.num
      })
    case 'number':
    default:
      return [...streams].sort((a, b) => a.num - b.num)
  }
}

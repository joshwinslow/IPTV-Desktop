import { useSyncExternalStore } from 'react'
import type { Stream } from '@renderer/api/xtream-service'

// Same localStorage + useSyncExternalStore pattern as favorites.ts — a
// renderer-only preference shared by every Guide instance (categories,
// favorites, channel lists all render the same EPGViewer/GuideTable).
const STORAGE_KEY = 'iptv-desktop-guide-sort'

export type GuideSortMode = 'number' | 'alphabetical' | 'favorites'
export type GuideSortDirection = 'asc' | 'desc'
export type GuideSortState = { mode: GuideSortMode; direction: GuideSortDirection }

const DEFAULT_STATE: GuideSortState = { mode: 'number', direction: 'asc' }

function isMode(v: unknown): v is GuideSortMode {
  return v === 'number' || v === 'alphabetical' || v === 'favorites'
}

// The key used to hold a bare mode string (pre-table-view). Parsed as JSON
// first so newer {mode, direction} values load correctly; falls back to
// treating the raw string as a legacy mode with the default direction.
function load(): GuideSortState {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return DEFAULT_STATE
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && isMode((parsed as { mode?: unknown }).mode)) {
      const direction = (parsed as { direction?: unknown }).direction === 'desc' ? 'desc' : 'asc'
      return { mode: (parsed as { mode: GuideSortMode }).mode, direction }
    }
  } catch {
    if (isMode(raw)) return { mode: raw, direction: 'asc' }
  }
  return DEFAULT_STATE
}

let state: GuideSortState = load()
const listeners = new Set<() => void>()

export function getGuideSortState(): GuideSortState {
  return state
}

export function setGuideSortState(next: GuideSortState): void {
  if (next.mode === state.mode && next.direction === state.direction) return
  state = next
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  listeners.forEach((listener) => listener())
}

// Convenience for the grid view's single-select sort dropdown, which has no
// direction control of its own — picking a mode there always resets to asc.
export function setGuideSortMode(mode: GuideSortMode): void {
  setGuideSortState({ mode, direction: 'asc' })
}

// Clicking a table column header: re-clicking the already-active column
// flips its direction, clicking a different column switches to it at asc.
export function setGuideSortColumn(mode: GuideSortMode): void {
  if (state.mode === mode) {
    setGuideSortState({ mode, direction: state.direction === 'asc' ? 'desc' : 'asc' })
  } else {
    setGuideSortState({ mode, direction: 'asc' })
  }
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useGuideSortState(): GuideSortState {
  return useSyncExternalStore(subscribe, getGuideSortState)
}

// Sorts a copy — never mutates the array the caller holds. `favoriteIds`
// only matters in 'favorites' mode but is always taken so callers can memo
// on it unconditionally.
export function sortStreams(
  streams: Stream[],
  { mode, direction }: GuideSortState,
  favoriteIds: ReadonlySet<number>
): Stream[] {
  const dir = direction === 'desc' ? -1 : 1
  switch (mode) {
    case 'alphabetical':
      return [...streams].sort((a, b) => dir * a.name.localeCompare(b.name))
    case 'favorites':
      return [...streams].sort((a, b) => {
        const rank = (s: Stream): number => (favoriteIds.has(s.stream_id) ? 0 : 1)
        return dir * (rank(a) - rank(b)) || a.num - b.num
      })
    case 'number':
    default:
      return [...streams].sort((a, b) => dir * (a.num - b.num))
  }
}

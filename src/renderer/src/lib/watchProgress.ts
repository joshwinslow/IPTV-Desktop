import { useSyncExternalStore } from 'react'
import { createSourceScopedStore } from '@renderer/lib/sourceScopedStore'

// Resume positions for VOD, on the same per-source-scoped store as
// favorites.ts / categoryFavorites.ts.
//
// Live TV has no equivalent — there is nothing to resume — so this is the one
// store with no live counterpart.

const BASE_KEY = 'iptv-desktop-watch-progress'

// Past this fraction a title counts as finished: the entry is dropped so the
// detail page offers Play rather than "Resume from 1:46:58", and it leaves
// Continue Watching instead of sitting there forever.
const COMPLETE_FRACTION = 0.95
// Below this there's nothing worth resuming to — an accidental open shouldn't
// litter Continue Watching.
const MIN_RESUME_SECS = 30
// Bounds the stored list; localStorage is small and only recent titles matter.
const MAX_ENTRIES = 200

export type WatchKind = 'movie' | 'episode'

export type WatchProgress = {
  kind: WatchKind
  /** stream_id for a movie, episode id for an episode — both as strings. */
  id: string
  title: string
  posterUrl?: string
  /** The category grid this title lives in, so Continue Watching can link back. */
  categoryId: string
  positionSecs: number
  durationSecs: number
  updatedAt: number
  /** Episodes only — enough to reopen the series detail page. */
  seriesId?: number
  seriesTitle?: string
}

/** Stable identity across the two id namespaces. */
export function progressKey(kind: WatchKind, id: string | number): string {
  return `${kind}:${id}`
}

const store = createSourceScopedStore<WatchProgress>(BASE_KEY)

// Derived from the list, rebuilt only when it changes, so per-card lookups
// (one per poster in a grid) are O(1) and the Map stays reference-stable for
// useSyncExternalStore between changes.
let mapSource: WatchProgress[] | null = null
let byKey: ReadonlyMap<string, WatchProgress> = new Map()
function getMapSnapshot(): ReadonlyMap<string, WatchProgress> {
  const current = store.get()
  if (current !== mapSource) {
    mapSource = current
    byKey = new Map(current.map((entry) => [progressKey(entry.kind, entry.id), entry]))
  }
  return byKey
}

function persist(next: WatchProgress[]): void {
  // Most recent first, capped — the list is a recency feed, not an archive.
  store.set([...next].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_ENTRIES))
}

export function getProgress(kind: WatchKind, id: string | number): WatchProgress | undefined {
  return getMapSnapshot().get(progressKey(kind, id))
}

/**
 * Records a position, or clears the entry once the title is effectively
 * finished. Called on a slow tick while playing and on pause — never per
 * frame.
 */
export function recordProgress(
  entry: Omit<WatchProgress, 'updatedAt'> & { updatedAt?: number }
): void {
  const cache = store.get()
  const key = progressKey(entry.kind, entry.id)
  const others = cache.filter((e) => progressKey(e.kind, e.id) !== key)

  const finished =
    entry.durationSecs > 0 && entry.positionSecs / entry.durationSecs >= COMPLETE_FRACTION
  if (finished || entry.positionSecs < MIN_RESUME_SECS) {
    if (others.length !== cache.length) persist(others)
    return
  }

  persist([...others, { ...entry, updatedAt: entry.updatedAt ?? Date.now() }])
}

export function clearProgress(kind: WatchKind, id: string | number): void {
  const cache = store.get()
  const key = progressKey(kind, id)
  const next = cache.filter((e) => progressKey(e.kind, e.id) !== key)
  if (next.length !== cache.length) persist(next)
}

/** 0–100 for a poster's resume bar, or undefined when there's nothing to show. */
export function progressPercent(kind: WatchKind, id: string | number): number | undefined {
  const entry = getProgress(kind, id)
  if (!entry || entry.durationSecs <= 0) return undefined
  return Math.min(100, (entry.positionSecs / entry.durationSecs) * 100)
}

/** Most-recent-first. Drives the Home page's Continue Watching section. */
export function useWatchProgress(): WatchProgress[] {
  return useSyncExternalStore(store.subscribe, store.get)
}

export function useWatchProgressMap(): ReadonlyMap<string, WatchProgress> {
  return useSyncExternalStore(store.subscribe, getMapSnapshot)
}

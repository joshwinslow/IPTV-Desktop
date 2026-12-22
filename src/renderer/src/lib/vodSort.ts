import { useSyncExternalStore } from 'react'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'

// Sort order for the Movies / Series A–Z category grids. One remembered choice
// per scope — not per category, so it carries from one category to the next —
// and not source-scoped, since it's a viewing preference, not panel data.
// TMDB categories (`tmdb:` ids) keep their own choice per kind, defaulting to
// highest rated (the weighted rating): they're curated lists, where the best
// titles are the point, while provider categories default to A to Z.
// Same localStorage + useSyncExternalStore pattern as guideSort.ts.
//
// Each mode has a natural direction (A to Z, newest first, highest rated
// first) and `reversed` flips it. Picking a different mode resets to its
// natural direction. Titles missing the sort field stay last either way.
// Deliberately absent: "Recently added" — `added`
// (movies) and `last_modified` (series) are the panel's import time on the
// panels measured (the VOD test panel: 8,049 of 8,050 series stamped within 40 minutes).

export type VodSortMode = 'title' | 'newest' | 'rating'
export type VodSortState = { mode: VodSortMode; reversed: boolean }

export const VOD_SORT_OPTIONS: { value: VodSortMode; label: string }[] = [
  { value: 'title', label: 'Title' },
  { value: 'newest', label: 'Year' },
  { value: 'rating', label: 'Rating' }
]

/** How each mode reads in [natural, reversed] order. */
export const VOD_SORT_DIRECTION_LABELS: Record<VodSortMode, [string, string]> = {
  title: ['A to Z', 'Z to A'],
  newest: ['Newest first', 'Oldest first'],
  rating: ['Highest rated first', 'Lowest rated first']
}

/** Which remembered sort applies: a kind's provider grids, or its TMDB ones. */
export type VodSortScope = VodKind | 'tmdb-movie' | 'tmdb-series'

export function vodSortScope(kind: VodKind, tmdb: boolean): VodSortScope {
  return tmdb ? (kind === 'movie' ? 'tmdb-movie' : 'tmdb-series') : kind
}

const STORAGE_KEYS: Record<VodSortScope, string> = {
  movie: 'iptv-desktop-vod-sort-movie',
  series: 'iptv-desktop-vod-sort-series',
  'tmdb-movie': 'iptv-desktop-vod-sort-tmdb-movie',
  'tmdb-series': 'iptv-desktop-vod-sort-tmdb-series'
}

const TITLE_DEFAULT: VodSortState = { mode: 'title', reversed: false }
const RATING_DEFAULT: VodSortState = { mode: 'rating', reversed: false }
const DEFAULT_STATES: Record<VodSortScope, VodSortState> = {
  movie: TITLE_DEFAULT,
  series: TITLE_DEFAULT,
  'tmdb-movie': RATING_DEFAULT,
  'tmdb-series': RATING_DEFAULT
}

function isMode(v: unknown): v is VodSortMode {
  return v === 'title' || v === 'newest' || v === 'rating'
}

// Older builds stored a bare mode string; newer ones store {mode, reversed}.
function load(scope: VodSortScope): VodSortState {
  const raw = localStorage.getItem(STORAGE_KEYS[scope])
  if (!raw) return DEFAULT_STATES[scope]
  if (isMode(raw)) return { mode: raw, reversed: false }
  try {
    const parsed = JSON.parse(raw) as { mode?: unknown; reversed?: unknown } | null
    if (parsed && isMode(parsed.mode))
      return { mode: parsed.mode, reversed: parsed.reversed === true }
  } catch {
    // fall through to the default
  }
  return DEFAULT_STATES[scope]
}

const state: Record<VodSortScope, VodSortState> = {
  movie: load('movie'),
  series: load('series'),
  'tmdb-movie': load('tmdb-movie'),
  'tmdb-series': load('tmdb-series')
}
const listeners = new Set<() => void>()

function setState(scope: VodSortScope, next: VodSortState): void {
  const prev = state[scope]
  if (prev.mode === next.mode && prev.reversed === next.reversed) return
  state[scope] = next
  localStorage.setItem(STORAGE_KEYS[scope], JSON.stringify(next))
  listeners.forEach((listener) => listener())
}

/** Picking a mode always starts at its natural direction. */
export function setVodSortMode(scope: VodSortScope, mode: VodSortMode): void {
  setState(scope, { mode, reversed: false })
}

export function toggleVodSortDirection(scope: VodSortScope): void {
  setState(scope, { mode: state[scope].mode, reversed: !state[scope].reversed })
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function getVodSortState(scope: VodSortScope): VodSortState {
  return state[scope]
}

export function useVodSortState(scope: VodSortScope): VodSortState {
  return useSyncExternalStore(subscribe, () => state[scope])
}

type Sortable = { title: string; year?: number; rating?: number }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * Compares a field that may be missing, with missing always last whichever
 * way the list runs. Operator-scraped metadata leaves rating/year empty often
 * enough that sorting absent as 0 would bury the list's real end under
 * "unrated" (or, reversed, lead with it).
 */
function byField(a: number | undefined, b: number | undefined, ascending: boolean): number {
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  return ascending ? a - b : b - a
}

/**
 * Sorts a copy — never mutates the caller's array. `reversed` flips only the
 * primary key; tie-breaks keep their natural order (so "Oldest first" still
 * lists a year's best-rated titles first).
 */
export function sortVodItems<T extends Sortable>(
  items: T[],
  mode: VodSortMode,
  reversed = false
): T[] {
  const byTitle = (a: T, b: T): number => collator.compare(a.title, b.title)
  switch (mode) {
    case 'newest':
      return [...items].sort(
        (a, b) =>
          byField(a.year, b.year, reversed) || byField(a.rating, b.rating, false) || byTitle(a, b)
      )
    case 'rating':
      return [...items].sort(
        (a, b) =>
          byField(a.rating, b.rating, reversed) || byField(a.year, b.year, false) || byTitle(a, b)
      )
    case 'title':
    default:
      return [...items].sort((a, b) => (reversed ? byTitle(b, a) : byTitle(a, b)))
  }
}

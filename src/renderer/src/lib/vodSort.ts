import { useSyncExternalStore } from 'react'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'

// Sort order for the Movies / Series A–Z category grids. One remembered choice
// per kind — not per category, so it carries from one category to the next —
// and not source-scoped, since it's a viewing preference, not panel data.
// Same localStorage + useSyncExternalStore pattern as guideSort.ts.
//
// Each mode has one fixed, natural direction (no asc/desc toggle): nobody
// wants "worst rated first". Deliberately absent: "Recently added" — `added`
// (movies) and `last_modified` (series) are the panel's import time on the
// panels measured (the VOD test panel: 8,049 of 8,050 series stamped within 40 minutes).

export type VodSortMode = 'title' | 'newest' | 'rating'

export const VOD_SORT_OPTIONS: { value: VodSortMode; label: string }[] = [
  { value: 'title', label: 'Title' },
  { value: 'newest', label: 'Newest' },
  { value: 'rating', label: 'Top Rated' }
]

const STORAGE_KEYS: Record<VodKind, string> = {
  movie: 'iptv-desktop-vod-sort-movie',
  series: 'iptv-desktop-vod-sort-series'
}

function isMode(v: unknown): v is VodSortMode {
  return v === 'title' || v === 'newest' || v === 'rating'
}

function load(kind: VodKind): VodSortMode {
  const raw = localStorage.getItem(STORAGE_KEYS[kind])
  return isMode(raw) ? raw : 'title'
}

const state: Record<VodKind, VodSortMode> = { movie: load('movie'), series: load('series') }
const listeners = new Set<() => void>()

export function setVodSortMode(kind: VodKind, mode: VodSortMode): void {
  if (state[kind] === mode) return
  state[kind] = mode
  localStorage.setItem(STORAGE_KEYS[kind], mode)
  listeners.forEach((listener) => listener())
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useVodSortMode(kind: VodKind): VodSortMode {
  return useSyncExternalStore(subscribe, () => state[kind])
}

type Sortable = { title: string; year?: number; rating?: number }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/**
 * Descending on a field that may be missing, with missing always last.
 * Operator-scraped metadata leaves rating/year empty often enough that
 * sorting absent as 0 would bury the list's real end under "unrated".
 */
function desc(a: number | undefined, b: number | undefined): number {
  if (a === undefined) return b === undefined ? 0 : 1
  if (b === undefined) return -1
  return b - a
}

/** Sorts a copy — never mutates the caller's array. */
export function sortVodItems<T extends Sortable>(items: T[], mode: VodSortMode): T[] {
  const byTitle = (a: T, b: T): number => collator.compare(a.title, b.title)
  switch (mode) {
    case 'newest':
      return [...items].sort(
        (a, b) => desc(a.year, b.year) || desc(a.rating, b.rating) || byTitle(a, b)
      )
    case 'rating':
      return [...items].sort(
        (a, b) => desc(a.rating, b.rating) || desc(a.year, b.year) || byTitle(a, b)
      )
    case 'title':
    default:
      return [...items].sort(byTitle)
  }
}

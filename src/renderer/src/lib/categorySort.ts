import { useSyncExternalStore } from 'react'
import type { Category } from '@renderer/api/xtream-service'

// Same localStorage + useSyncExternalStore pattern as guideSort.ts. Categories
// have no channel-number equivalent, so alphabetical (not "number") is the
// default mode.
const STORAGE_KEY = 'iptv-desktop-category-sort'

export type CategorySortMode = 'alphabetical' | 'favorites'

function load(): CategorySortMode {
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw === 'favorites' ? raw : 'alphabetical'
}

let mode: CategorySortMode = load()
const listeners = new Set<() => void>()

export function getCategorySortMode(): CategorySortMode {
  return mode
}

export function setCategorySortMode(next: CategorySortMode): void {
  if (next === mode) return
  mode = next
  localStorage.setItem(STORAGE_KEY, next)
  listeners.forEach((listener) => listener())
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useCategorySortMode(): CategorySortMode {
  return useSyncExternalStore(subscribe, getCategorySortMode)
}

// Sorts a copy — never mutates the array the caller holds. `favoriteIds` only
// matters in 'favorites' mode, but is always taken so callers can memo on it
// unconditionally.
export function sortCategories(
  categories: Category[],
  mode: CategorySortMode,
  favoriteIds: ReadonlySet<string>
): Category[] {
  switch (mode) {
    case 'favorites':
      return [...categories].sort((a, b) => {
        const rank = (c: Category): number => (favoriteIds.has(c.category_id) ? 0 : 1)
        return rank(a) - rank(b) || a.category_name.localeCompare(b.category_name)
      })
    case 'alphabetical':
    default:
      return [...categories].sort((a, b) => a.category_name.localeCompare(b.category_name))
  }
}

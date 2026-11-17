import { useSyncExternalStore } from 'react'
import { createSourceScopedStore, type SourceScopedStore } from '@renderer/lib/sourceScopedStore'

// Pin / hide for the Movies and Series browse rows.
//
// One store per kind, never a shared one: the panel numbers live, VOD, and
// series categories independently from 1, so a bare `category_id` means a
// different category in each namespace. (That collision is exactly why
// categoryFavorites.ts — keyed by bare id, and live-only in practice — can't be
// reused here.) A future VOD category favorite belongs in these stores too.

export type VodKind = 'movie' | 'series'

export type CategoryPref = {
  categoryId: string
  mode: 'pinned' | 'hidden'
}

const stores: Record<VodKind, SourceScopedStore<CategoryPref>> = {
  movie: createSourceScopedStore<CategoryPref>('iptv-desktop-category-prefs-movie'),
  series: createSourceScopedStore<CategoryPref>('iptv-desktop-category-prefs-series')
}

function without(kind: VodKind, categoryId: string): CategoryPref[] {
  return stores[kind].get().filter((p) => p.categoryId !== categoryId)
}

/** Pins go to the front: "Pin to Top" puts the newest pin first. Unhides it too. */
export function pinCategory(kind: VodKind, categoryId: string): void {
  stores[kind].set([{ categoryId, mode: 'pinned' }, ...without(kind, categoryId)])
}

export function hideCategory(kind: VodKind, categoryId: string): void {
  stores[kind].set([...without(kind, categoryId), { categoryId, mode: 'hidden' }])
}

/** Clears either a pin or a hide — both return the category to panel order. */
export function resetCategory(kind: VodKind, categoryId: string): void {
  stores[kind].set(without(kind, categoryId))
}

export function unhideAllCategories(kind: VodKind): void {
  stores[kind].set(stores[kind].get().filter((p) => p.mode !== 'hidden'))
}

/** Stored order: pinned entries most-recent-pin first. */
export function useCategoryPrefs(kind: VodKind): CategoryPref[] {
  const store = stores[kind]
  return useSyncExternalStore(store.subscribe, store.get)
}

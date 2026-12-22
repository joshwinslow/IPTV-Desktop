import { useSyncExternalStore } from 'react'
import { createSourceScopedStore, type SourceScopedStore } from '@renderer/lib/sourceScopedStore'
import { mergedOrder, movedTo } from '@renderer/lib/categoryOrder'

// Order and hide for the Movies and Series browse rows (the provider tab).
//
// One store per kind, never a shared one: the panel numbers live, VOD, and
// series categories independently from 1, so a bare `category_id` means a
// different category in each namespace. (That collision is exactly why
// categoryFavorites.ts — keyed by bare id, and live-only in practice — can't be
// reused here.) A future VOD category favorite belongs in these stores too.

export type VodKind = 'movie' | 'series'

/**
 * 'pinned' is legacy: pins were the only way to reorder before rows could be
 * dragged. Until the user first reorders, existing pins still lead the page
 * (newest first); the first reorder folds them into the saved order.
 */
export type CategoryPref = {
  categoryId: string
  mode: 'pinned' | 'hidden'
}

const stores: Record<VodKind, SourceScopedStore<CategoryPref>> = {
  movie: createSourceScopedStore<CategoryPref>('iptv-desktop-category-prefs-movie'),
  series: createSourceScopedStore<CategoryPref>('iptv-desktop-category-prefs-series')
}

/**
 * The user's row order as category ids, source-scoped like the prefs (ids are
 * panel data). Empty until the first reorder: panel order, legacy pins first.
 */
const orderStores: Record<VodKind, SourceScopedStore<string>> = {
  movie: createSourceScopedStore<string>('iptv-desktop-category-order-movie'),
  series: createSourceScopedStore<string>('iptv-desktop-category-order-series')
}

function without(kind: VodKind, categoryId: string): CategoryPref[] {
  return stores[kind].get().filter((p) => p.categoryId !== categoryId)
}

/**
 * Every category id (hidden ones included, so they come back where they were),
 * in the order the page shows them.
 */
export function orderedCategoryIds(
  panelIds: readonly string[],
  saved: readonly string[],
  prefs: readonly CategoryPref[]
): string[] {
  if (saved.length > 0) return mergedOrder(panelIds, saved)
  const present = new Set(panelIds)
  const pinned = prefs
    .filter((p) => p.mode === 'pinned' && present.has(p.categoryId))
    .map((p) => p.categoryId)
  const pinnedSet = new Set(pinned)
  return [...pinned, ...panelIds.filter((id) => !pinnedSet.has(id))]
}

function saveOrder(kind: VodKind, order: string[]): void {
  orderStores[kind].set(order)
  // The order now carries the pins' positions; dropping them keeps the
  // legacy fallback from ever disagreeing with it.
  if (stores[kind].get().some((p) => p.mode === 'pinned'))
    stores[kind].set(stores[kind].get().filter((p) => p.mode !== 'pinned'))
}

/** A drag that ended with `activeId` over `overId`. `current` is orderedCategoryIds. */
export function moveCategory(
  kind: VodKind,
  current: readonly string[],
  activeId: string,
  overId: string
): void {
  saveOrder(
    kind,
    movedTo(current, (id) => id, activeId, overId)
  )
}

export function moveCategoryToTop(kind: VodKind, current: readonly string[], id: string): void {
  saveOrder(kind, [id, ...current.filter((c) => c !== id)])
}

export function hideCategory(kind: VodKind, categoryId: string): void {
  stores[kind].set([...without(kind, categoryId), { categoryId, mode: 'hidden' }])
}

/** Clears a hide (or a legacy pin): the category returns to its place in the order. */
export function resetCategory(kind: VodKind, categoryId: string): void {
  stores[kind].set(without(kind, categoryId))
}

export function unhideAllCategories(kind: VodKind): void {
  stores[kind].set(stores[kind].get().filter((p) => p.mode !== 'hidden'))
}

export function useCategoryPrefs(kind: VodKind): CategoryPref[] {
  const store = stores[kind]
  return useSyncExternalStore(store.subscribe, store.get)
}

export function useCategoryOrder(kind: VodKind): string[] {
  const store = orderStores[kind]
  return useSyncExternalStore(store.subscribe, store.get)
}

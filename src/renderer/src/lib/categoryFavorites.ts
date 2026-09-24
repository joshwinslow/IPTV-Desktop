import { useSyncExternalStore } from 'react'
import { createIdSetSelector, createSourceScopedStore } from '@renderer/lib/sourceScopedStore'

export type FavoriteCategory = {
  categoryId: string
  categoryName: string
}

const store = createSourceScopedStore<FavoriteCategory>('iptv-desktop-favorite-categories')
// Per-category lookups happen once per category card, so keep them O(1).
const getIds = createIdSetSelector(store, (f) => f.categoryId)

export function toggleFavoriteCategory(favorite: FavoriteCategory): void {
  store.set(
    getIds().has(favorite.categoryId)
      ? store.get().filter((f) => f.categoryId !== favorite.categoryId)
      : [...store.get(), favorite]
  )
}

export function useFavoriteCategories(): FavoriteCategory[] {
  return useSyncExternalStore(store.subscribe, store.get)
}

export function useFavoriteCategoryIds(): ReadonlySet<string> {
  return useSyncExternalStore(store.subscribe, getIds)
}

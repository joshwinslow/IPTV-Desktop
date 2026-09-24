import { useSyncExternalStore } from 'react'
import { createIdSetSelector, createSourceScopedStore } from '@renderer/lib/sourceScopedStore'

export type FavoriteStream = {
  streamId: number
  streamName: string
  streamIcon: string
  categoryId: string
}

const store = createSourceScopedStore<FavoriteStream>('iptv-desktop-favorite-streams')
// Per-stream lookups happen once per guide row, so keep them O(1).
const getIds = createIdSetSelector(store, (f) => f.streamId)

export function toggleFavoriteStream(favorite: FavoriteStream): void {
  store.set(
    getIds().has(favorite.streamId)
      ? store.get().filter((f) => f.streamId !== favorite.streamId)
      : [...store.get(), favorite]
  )
}

// Non-hook read for code that runs outside React, e.g. route loaders.
export const getFavoriteStreams = store.get

export function useFavoriteStreams(): FavoriteStream[] {
  return useSyncExternalStore(store.subscribe, store.get)
}

export function useFavoriteStreamIds(): ReadonlySet<number> {
  return useSyncExternalStore(store.subscribe, getIds)
}

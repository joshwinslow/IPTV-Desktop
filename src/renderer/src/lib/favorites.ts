import { useSyncExternalStore } from 'react'
import {
  getActiveSourceId,
  onActiveSourceChange,
  registerSourceDeleteHandler
} from '@renderer/lib/sources'

const BASE_KEY = 'iptv-desktop-favorite-streams'

function storageKey(sourceId: string): string {
  return `${BASE_KEY}:${sourceId}`
}

export type FavoriteStream = {
  streamId: number
  streamName: string
  streamIcon: string
  categoryId: string
}

function load(): FavoriteStream[] {
  const sourceId = getActiveSourceId()
  if (!sourceId) return []
  try {
    const raw = localStorage.getItem(storageKey(sourceId))
    return raw ? (JSON.parse(raw) as FavoriteStream[]) : []
  } catch {
    return []
  }
}

let cache: FavoriteStream[] = load()
// Derived alongside the array so per-stream lookups (one per guide row) are
// O(1) instead of scanning the list.
let idCache: ReadonlySet<number> = new Set(cache.map((f) => f.streamId))
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

function persist(next: FavoriteStream[]): void {
  const sourceId = getActiveSourceId()
  cache = next
  idCache = new Set(cache.map((f) => f.streamId))
  if (sourceId) localStorage.setItem(storageKey(sourceId), JSON.stringify(cache))
  notify()
}

export function isFavoriteStream(streamId: number): boolean {
  return idCache.has(streamId)
}

export function toggleFavoriteStream(favorite: FavoriteStream): void {
  persist(
    isFavoriteStream(favorite.streamId)
      ? cache.filter((f) => f.streamId !== favorite.streamId)
      : [...cache, favorite]
  )
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

function getSnapshot(): FavoriteStream[] {
  return cache
}

// Non-hook read for code that runs outside React, e.g. route loaders.
export function getFavoriteStreams(): FavoriteStream[] {
  return cache
}

function getIdSnapshot(): ReadonlySet<number> {
  return idCache
}

export function useFavoriteStreams(): FavoriteStream[] {
  return useSyncExternalStore(subscribe, getSnapshot)
}

export function useFavoriteStreamIds(): ReadonlySet<number> {
  return useSyncExternalStore(subscribe, getIdSnapshot)
}

// Reload from the newly-active source's scoped key when the active source
// switches (or is fixed up at boot), and notify this store's own listeners
// so useSyncExternalStore consumers re-render.
onActiveSourceChange(() => {
  cache = load()
  idCache = new Set(cache.map((f) => f.streamId))
  notify()
})

registerSourceDeleteHandler((sourceId) => {
  localStorage.removeItem(storageKey(sourceId))
  // If the cleared/deleted source is the active one, reload the now-empty
  // cache and notify so useSyncExternalStore consumers re-render immediately
  // instead of showing stale data until next reload.
  if (sourceId === getActiveSourceId()) {
    cache = load()
    idCache = new Set(cache.map((f) => f.streamId))
    notify()
  }
})

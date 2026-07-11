import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'iptv-desktop-favorite-streams'

export type FavoriteStream = {
  streamId: number
  streamName: string
  streamIcon: string
  categoryId: string
}

function load(): FavoriteStream[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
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

function persist(next: FavoriteStream[]): void {
  cache = next
  idCache = new Set(cache.map((f) => f.streamId))
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  listeners.forEach((listener) => listener())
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

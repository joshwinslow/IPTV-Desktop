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
const listeners = new Set<() => void>()

function persist(next: FavoriteStream[]): void {
  cache = next
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  listeners.forEach((listener) => listener())
}

export function isFavoriteStream(streamId: number): boolean {
  return cache.some((f) => f.streamId === streamId)
}

export function toggleFavoriteStream(favorite: FavoriteStream): void {
  persist(
    isFavoriteStream(favorite.streamId)
      ? cache.filter((f) => f.streamId !== favorite.streamId)
      : [...cache, favorite],
  )
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

function getSnapshot(): FavoriteStream[] {
  return cache
}

export function useFavoriteStreams(): FavoriteStream[] {
  return useSyncExternalStore(subscribe, getSnapshot)
}

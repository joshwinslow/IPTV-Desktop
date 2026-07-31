import { useSyncExternalStore } from 'react'
import {
  getActiveSourceId,
  onActiveSourceChange,
  registerSourceDeleteHandler
} from '@renderer/lib/sources'

const BASE_KEY = 'iptv-desktop-favorite-categories'

function storageKey(sourceId: string): string {
  return `${BASE_KEY}:${sourceId}`
}

export type FavoriteCategory = {
  categoryId: string
  categoryName: string
}

function load(): FavoriteCategory[] {
  const sourceId = getActiveSourceId()
  if (!sourceId) return []
  try {
    const raw = localStorage.getItem(storageKey(sourceId))
    return raw ? (JSON.parse(raw) as FavoriteCategory[]) : []
  } catch {
    return []
  }
}

let cache: FavoriteCategory[] = load()
// Derived alongside the array so per-category lookups (one per category card)
// are O(1) instead of scanning the list.
let idCache: ReadonlySet<string> = new Set(cache.map((f) => f.categoryId))
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

function persist(next: FavoriteCategory[]): void {
  const sourceId = getActiveSourceId()
  cache = next
  idCache = new Set(cache.map((f) => f.categoryId))
  if (sourceId) localStorage.setItem(storageKey(sourceId), JSON.stringify(cache))
  notify()
}

export function isFavoriteCategory(categoryId: string): boolean {
  return idCache.has(categoryId)
}

export function toggleFavoriteCategory(favorite: FavoriteCategory): void {
  persist(
    isFavoriteCategory(favorite.categoryId)
      ? cache.filter((f) => f.categoryId !== favorite.categoryId)
      : [...cache, favorite]
  )
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

function getSnapshot(): FavoriteCategory[] {
  return cache
}

// Non-hook read for code that runs outside React, e.g. route loaders.
export function getFavoriteCategories(): FavoriteCategory[] {
  return cache
}

function getIdSnapshot(): ReadonlySet<string> {
  return idCache
}

export function useFavoriteCategories(): FavoriteCategory[] {
  return useSyncExternalStore(subscribe, getSnapshot)
}

export function useFavoriteCategoryIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, getIdSnapshot)
}

// Reload from the newly-active source's scoped key when the active source
// switches (or is fixed up at boot), and notify this store's own listeners
// so useSyncExternalStore consumers re-render.
onActiveSourceChange(() => {
  cache = load()
  idCache = new Set(cache.map((f) => f.categoryId))
  notify()
})

registerSourceDeleteHandler((sourceId) => {
  localStorage.removeItem(storageKey(sourceId))
  // If the cleared/deleted source is the active one, reload the now-empty
  // cache and notify so useSyncExternalStore consumers re-render immediately
  // instead of showing stale data until next reload.
  if (sourceId === getActiveSourceId()) {
    cache = load()
    idCache = new Set(cache.map((f) => f.categoryId))
    notify()
  }
})

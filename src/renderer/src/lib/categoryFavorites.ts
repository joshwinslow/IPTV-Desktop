import { useSyncExternalStore } from 'react'

const STORAGE_KEY = 'iptv-desktop-favorite-categories'

export type FavoriteCategory = {
  categoryId: string
  categoryName: string
}

function load(): FavoriteCategory[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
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

function persist(next: FavoriteCategory[]): void {
  cache = next
  idCache = new Set(cache.map((f) => f.categoryId))
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cache))
  listeners.forEach((listener) => listener())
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

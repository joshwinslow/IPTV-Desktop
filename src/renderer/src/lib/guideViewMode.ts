import { useSyncExternalStore } from 'react'

// Same localStorage + useSyncExternalStore pattern as guideSort.ts — a
// renderer-only preference shared by every Guide instance (categories,
// favorites, channel lists all render whichever view is active).
const STORAGE_KEY = 'iptv-desktop-guide-view'

export type GuideViewMode = 'grid' | 'table'

function load(): GuideViewMode {
  return localStorage.getItem(STORAGE_KEY) === 'table' ? 'table' : 'grid'
}

let mode: GuideViewMode = load()
const listeners = new Set<() => void>()

export function getGuideViewMode(): GuideViewMode {
  return mode
}

export function setGuideViewMode(next: GuideViewMode): void {
  if (next === mode) return
  mode = next
  localStorage.setItem(STORAGE_KEY, next)
  listeners.forEach((listener) => listener())
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function useGuideViewMode(): GuideViewMode {
  return useSyncExternalStore(subscribe, getGuideViewMode)
}

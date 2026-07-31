import { useSyncExternalStore } from 'react'
import {
  getActiveSourceId,
  onActiveSourceChange,
  registerSourceDeleteHandler
} from '@renderer/lib/sources'

const BASE_KEY = 'iptv-desktop-channel-lists'

function storageKey(sourceId: string): string {
  return `${BASE_KEY}:${sourceId}`
}

// Same shape as FavoriteStream: everything needed to re-resolve the live
// Stream object from the panel (categoryId drives the loader fetch).
export type ChannelListEntry = {
  streamId: number
  streamName: string
  streamIcon: string
  categoryId: string
}

export type ChannelList = {
  id: string
  name: string
  channels: ChannelListEntry[]
}

function load(): ChannelList[] {
  const sourceId = getActiveSourceId()
  if (!sourceId) return []
  try {
    const raw = localStorage.getItem(storageKey(sourceId))
    return raw ? (JSON.parse(raw) as ChannelList[]) : []
  } catch {
    return []
  }
}

let cache: ChannelList[] = load()
const listeners = new Set<() => void>()

function notify(): void {
  listeners.forEach((listener) => listener())
}

function persist(next: ChannelList[]): void {
  const sourceId = getActiveSourceId()
  cache = next
  if (sourceId) localStorage.setItem(storageKey(sourceId), JSON.stringify(cache))
  notify()
}

export function createChannelList(name: string): ChannelList {
  const list: ChannelList = { id: crypto.randomUUID(), name, channels: [] }
  persist([...cache, list])
  return list
}

export function renameChannelList(id: string, name: string): void {
  persist(cache.map((l) => (l.id === id ? { ...l, name } : l)))
}

export function deleteChannelList(id: string): void {
  persist(cache.filter((l) => l.id !== id))
}

export function isChannelInList(list: ChannelList, streamId: number): boolean {
  return list.channels.some((c) => c.streamId === streamId)
}

export function toggleChannelInList(listId: string, entry: ChannelListEntry): void {
  persist(
    cache.map((l) => {
      if (l.id !== listId) return l
      return isChannelInList(l, entry.streamId)
        ? { ...l, channels: l.channels.filter((c) => c.streamId !== entry.streamId) }
        : { ...l, channels: [...l.channels, entry] }
    })
  )
}

function subscribe(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

function getSnapshot(): ChannelList[] {
  return cache
}

// Non-hook read for code that runs outside React, e.g. route loaders.
export function getChannelLists(): ChannelList[] {
  return cache
}

export function useChannelLists(): ChannelList[] {
  return useSyncExternalStore(subscribe, getSnapshot)
}

// Reload from the newly-active source's scoped key when the active source
// switches (or is fixed up at boot), and notify this store's own listeners
// so useSyncExternalStore consumers re-render.
onActiveSourceChange(() => {
  cache = load()
  notify()
})

registerSourceDeleteHandler((sourceId) => {
  localStorage.removeItem(storageKey(sourceId))
  // If the cleared/deleted source is the active one, reload the now-empty
  // cache and notify so useSyncExternalStore consumers re-render immediately
  // instead of showing stale data until next reload.
  if (sourceId === getActiveSourceId()) {
    cache = load()
    notify()
  }
})

import { useSyncExternalStore } from 'react'
import type { FavoriteStream } from '@renderer/lib/favorites'
import { createSourceScopedStore } from '@renderer/lib/sourceScopedStore'

// Same shape as FavoriteStream: everything needed to re-resolve the live
// Stream object from the panel (categoryId drives the loader fetch).
export type ChannelListEntry = FavoriteStream

export type ChannelList = {
  id: string
  name: string
  channels: ChannelListEntry[]
}

const store = createSourceScopedStore<ChannelList>('iptv-desktop-channel-lists')

export function createChannelList(name: string): ChannelList {
  const list: ChannelList = { id: crypto.randomUUID(), name, channels: [] }
  store.set([...store.get(), list])
  return list
}

export function renameChannelList(id: string, name: string): void {
  store.set(store.get().map((l) => (l.id === id ? { ...l, name } : l)))
}

export function deleteChannelList(id: string): void {
  store.set(store.get().filter((l) => l.id !== id))
}

export function isChannelInList(list: ChannelList, streamId: number): boolean {
  return list.channels.some((c) => c.streamId === streamId)
}

export function toggleChannelInList(listId: string, entry: ChannelListEntry): void {
  store.set(
    store.get().map((l) => {
      if (l.id !== listId) return l
      return isChannelInList(l, entry.streamId)
        ? { ...l, channels: l.channels.filter((c) => c.streamId !== entry.streamId) }
        : { ...l, channels: [...l.channels, entry] }
    })
  )
}

// Non-hook read for code that runs outside React, e.g. route loaders.
export const getChannelLists = store.get

export function useChannelLists(): ChannelList[] {
  return useSyncExternalStore(store.subscribe, store.get)
}

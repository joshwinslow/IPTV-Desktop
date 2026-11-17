import {
  getActiveSourceId,
  onActiveSourceChange,
  registerSourceDeleteHandler
} from '@renderer/lib/sources'

export type SourceScopedStore<T> = {
  /** Non-hook read for code that runs outside React, e.g. route loaders. */
  get: () => T[]
  /** Replace the active source's list, persist it, and notify subscribers. */
  set: (next: T[]) => void
  /** Pair with `get` in useSyncExternalStore for the hook. */
  subscribe: (onStoreChange: () => void) => () => void
}

/**
 * A localStorage-backed list scoped to the active source (favorites, favorite
 * categories, channel lists): stored under `${baseKey}:${sourceId}`, reloaded
 * whenever the active source switches, and purged when a source is deleted or
 * its data cleared. The unscoped `baseKey` itself is the pre-multi-source key
 * migrated in sources.ts (LEGACY_SCOPED_KEYS) — keep the two in sync.
 */
export function createSourceScopedStore<T>(baseKey: string): SourceScopedStore<T> {
  const storageKey = (sourceId: string): string => `${baseKey}:${sourceId}`

  const load = (): T[] => {
    const sourceId = getActiveSourceId()
    if (!sourceId) return []
    try {
      const raw = localStorage.getItem(storageKey(sourceId))
      const parsed: unknown = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? (parsed as T[]) : []
    } catch {
      return []
    }
  }

  let cache: T[] = load()
  const listeners = new Set<() => void>()
  const notify = (): void => listeners.forEach((listener) => listener())

  const reload = (): void => {
    cache = load()
    notify()
  }

  const set = (next: T[]): void => {
    cache = next
    const sourceId = getActiveSourceId()
    try {
      if (sourceId) localStorage.setItem(storageKey(sourceId), JSON.stringify(next))
    } catch {
      // Quota/storage failure: the in-memory list still updates for this
      // session, it just won't survive a relaunch.
    }
    notify()
  }

  const get = (): T[] => cache

  const subscribe = (onStoreChange: () => void): (() => void) => {
    listeners.add(onStoreChange)
    return () => listeners.delete(onStoreChange)
  }

  // Reload from the newly-active source's scoped key when the active source
  // switches (or is fixed up at boot).
  onActiveSourceChange(reload)

  registerSourceDeleteHandler((sourceId) => {
    localStorage.removeItem(storageKey(sourceId))
    // If the cleared/deleted source is the active one, reload the now-empty
    // list so consumers re-render immediately instead of showing stale data.
    if (sourceId === getActiveSourceId()) reload()
  })

  return { get, set, subscribe }
}

/**
 * An id Set derived from a store's list, rebuilt only when the list itself
 * changes — so per-row lookups are O(1) and the Set stays reference-stable
 * for useSyncExternalStore and memoized consumers between changes.
 */
export function createIdSetSelector<T, K>(
  store: SourceScopedStore<T>,
  idOf: (item: T) => K
): () => ReadonlySet<K> {
  let source: T[] | null = null
  let ids: ReadonlySet<K> = new Set()
  return () => {
    const current = store.get()
    if (current !== source) {
      source = current
      ids = new Set(current.map(idOf))
    }
    return ids
  }
}

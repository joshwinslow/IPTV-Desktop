import { useSyncExternalStore } from 'react'
import type { XtreamSource } from '@shared/types'

export type { XtreamSource }

// Central source-of-truth for multi-source support: the list of configured
// Xtream provider accounts, which one is active, and the plumbing that lets
// per-source data stores (favorites, channel lists) and the API client react
// to switches/edits/deletes without importing each other (avoids cycles).

const ACTIVE_SOURCE_ID_KEY = 'iptv-desktop-active-source-id'

// Legacy plaintext keys, kept only so any credentials saved before the move
// to safeStorage-backed IPC persistence can be migrated into a source.
const LS_SERVER_URL = 'iptv-desktop-server-url'
const LS_USERNAME = 'iptv-desktop-username'
const LS_PASSWORD = 'iptv-desktop-password'

// Legacy unscoped keys from before per-source data existed. Moved onto the
// first migrated source's scoped key on first boot after this feature ships.
// Must match the createSourceScopedStore() keys in favorites.ts /
// categoryFavorites.ts / channelLists.ts.
const LEGACY_SCOPED_KEYS = [
  'iptv-desktop-favorite-streams',
  'iptv-desktop-favorite-categories',
  'iptv-desktop-channel-lists'
]

export type SourceInput = {
  name: string
  baseUrl: string
  username: string
  password: string
}

// The common name the user gave the source, falling back to its hostname so
// there's always something short and recognizable to show in the sidebar and
// Settings instead of the raw URL.
export function sourceDisplayName(source: XtreamSource): string {
  if (source.name) return source.name
  try {
    return new URL(source.baseUrl).hostname
  } catch {
    return source.baseUrl
  }
}

// ── Load status ─────────────────────────────────────────────────────────
// 'loading' until boot() settles. Layout gates the first-run setup screen on
// 'ready' so a fresh launch doesn't flash "no sources" while the IPC read for
// the real list is still in flight, and shows a retryable error on 'error'
// instead of an empty window that never finishes loading.
export type SourcesStatus = 'loading' | 'ready' | 'error'
let sourcesStatus: SourcesStatus = 'loading'
const statusListeners = new Set<() => void>()

function setSourcesStatus(next: SourcesStatus): void {
  sourcesStatus = next
  statusListeners.forEach((listener) => listener())
}

function subscribeStatus(onStoreChange: () => void): () => void {
  statusListeners.add(onStoreChange)
  return () => statusListeners.delete(onStoreChange)
}

function getStatusSnapshot(): SourcesStatus {
  return sourcesStatus
}

export function useSourcesStatus(): SourcesStatus {
  return useSyncExternalStore(subscribeStatus, getStatusSnapshot)
}

// ── Sources list ────────────────────────────────────────────────────────
let sources: XtreamSource[] = []
const sourceListListeners = new Set<() => void>()

function notifySourceListListeners(): void {
  sourceListListeners.forEach((listener) => listener())
}

function subscribeSourceList(onStoreChange: () => void): () => void {
  sourceListListeners.add(onStoreChange)
  return () => sourceListListeners.delete(onStoreChange)
}

function getSourcesSnapshot(): XtreamSource[] {
  return sources
}

// Non-hook read for code that runs outside React, e.g. route loaders.
export function getSources(): XtreamSource[] {
  return sources
}

export function useSources(): XtreamSource[] {
  return useSyncExternalStore(subscribeSourceList, getSourcesSnapshot)
}

function applySources(next: XtreamSource[]): void {
  sources = next
  recomputeActiveSourceCache()
  notifySourceListListeners()
}

// ── Active source id ────────────────────────────────────────────────────
function readActiveSourceIdFromStorage(): string | null {
  try {
    return localStorage.getItem(ACTIVE_SOURCE_ID_KEY)
  } catch {
    return null
  }
}

let activeSourceId: string | null = readActiveSourceIdFromStorage()
let activeSourceCache: XtreamSource | null = null
const activeIdListeners = new Set<() => void>()

function recomputeActiveSourceCache(): void {
  activeSourceCache = sources.find((s) => s.id === activeSourceId) ?? null
}

export function getActiveSourceId(): string | null {
  return activeSourceId
}

// Fires whenever the active source id itself changes (switch, delete
// fallback, boot-time fix-up) - not on unrelated edits to the sources list.
// Per-source data stores subscribe to reload their scoped cache.
export function onActiveSourceChange(listener: () => void): () => void {
  activeIdListeners.add(listener)
  return () => activeIdListeners.delete(listener)
}

function applyActiveSourceId(id: string | null): void {
  if (id === activeSourceId) return
  activeSourceId = id
  try {
    if (id) localStorage.setItem(ACTIVE_SOURCE_ID_KEY, id)
    else localStorage.removeItem(ACTIVE_SOURCE_ID_KEY)
  } catch {
    // Ignore storage write failures - the in-memory id still updates for
    // this session.
  }
  recomputeActiveSourceCache()
  activeIdListeners.forEach((listener) => listener())
}

export function setActiveSource(id: string): void {
  applyActiveSourceId(id)
}

export function getActiveSource(): XtreamSource | null {
  return activeSourceCache
}

function subscribeActiveSource(onStoreChange: () => void): () => void {
  sourceListListeners.add(onStoreChange)
  activeIdListeners.add(onStoreChange)
  return () => {
    sourceListListeners.delete(onStoreChange)
    activeIdListeners.delete(onStoreChange)
  }
}

export function useActiveSource(): XtreamSource | null {
  return useSyncExternalStore(subscribeActiveSource, getActiveSource)
}

// Layout only mounts routes once status is 'ready' && sources.length > 0, and
// boot()/deleteSource() always fix up activeSourceId to a valid source
// whenever one exists - so callers can rely on this never actually being null.
export function getActiveSourceOrThrow(): XtreamSource {
  const source = getActiveSource()
  if (!source) throw new Error('No active source')
  return source
}

// ── Registries (avoid import cycles with per-source stores / api client) ──
const deleteHandlers = new Set<(sourceId: string) => void>()
const mutationHandlers = new Set<(sourceId: string) => void>()

// Per-source data stores (favorites, channel lists) register here to purge
// their scoped localStorage entry when a source is deleted.
export function registerSourceDeleteHandler(fn: (sourceId: string) => void): void {
  deleteHandlers.add(fn)
}

// The API client registers here to drop in-memory caches (categories,
// streams) tied to a source whose credentials changed or that was deleted.
export function registerSourceMutationHandler(fn: (sourceId: string) => void): void {
  mutationHandlers.add(fn)
}

// ── Mutations ───────────────────────────────────────────────────────────
async function persistSources(next: XtreamSource[]): Promise<void> {
  // Await the IPC write before mutating in-memory state so a failure (e.g.
  // safeStorage unavailable) surfaces to the caller without the UI having
  // already moved on.
  await window.api.saveSources(next)
  applySources(next)
}

export async function addSource(input: SourceInput): Promise<XtreamSource> {
  const source: XtreamSource = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    baseUrl: input.baseUrl.trim(),
    username: input.username.trim(),
    password: input.password.trim()
  }
  await persistSources([...sources, source])
  if (!activeSourceId) applyActiveSourceId(source.id)
  return source
}

export async function updateSource(id: string, input: SourceInput): Promise<void> {
  await persistSources(
    sources.map((s) =>
      s.id === id
        ? {
            ...s,
            name: input.name.trim(),
            baseUrl: input.baseUrl.trim(),
            username: input.username.trim(),
            password: input.password.trim()
          }
        : s
    )
  )
  mutationHandlers.forEach((fn) => fn(id))
}

// Purges a source's favorites, favorite categories, and channel lists
// without deleting the source itself - same registry as deleteSource, just
// without removing the source or dropping the API client's in-memory caches.
export function clearSourceData(id: string): void {
  deleteHandlers.forEach((fn) => fn(id))
}

export async function deleteSource(id: string): Promise<void> {
  const next = sources.filter((s) => s.id !== id)
  await persistSources(next)
  deleteHandlers.forEach((fn) => fn(id))
  mutationHandlers.forEach((fn) => fn(id))
  if (activeSourceId === id) applyActiveSourceId(next[0]?.id ?? null)
}

// ── Boot / migrations ───────────────────────────────────────────────────
function migrateLegacyLocalStorageCredentials(): XtreamSource | null {
  const baseUrl = localStorage.getItem(LS_SERVER_URL)
  const username = localStorage.getItem(LS_USERNAME)
  const password = localStorage.getItem(LS_PASSWORD)
  if (!baseUrl || !username || !password) return null

  localStorage.removeItem(LS_SERVER_URL)
  localStorage.removeItem(LS_USERNAME)
  localStorage.removeItem(LS_PASSWORD)
  return { id: crypto.randomUUID(), name: '', baseUrl, username, password }
}

// Moves the pre-multi-source unscoped favorites/lists data onto the first
// source's scoped key. Only ever meaningful the first time this runs: after
// that the legacy keys no longer exist.
function migrateLegacyScopedData(firstSourceId: string): void {
  for (const key of LEGACY_SCOPED_KEYS) {
    const raw = localStorage.getItem(key)
    if (raw === null) continue
    localStorage.setItem(`${key}:${firstSourceId}`, raw)
    localStorage.removeItem(key)
  }
}

let loadPromise: Promise<void> | null = null

// Kicked off once at module import (see bottom of file); safe to await
// repeatedly from anywhere that needs sources guaranteed-loaded first (the
// API client's getCredentials(), the Settings page, etc). A failed boot is
// not cached, so the next call (e.g. Layout's retry button) tries again.
export function ensureSourcesLoaded(): Promise<void> {
  if (!loadPromise) {
    setSourcesStatus('loading')
    loadPromise = boot().then(
      () => setSourcesStatus('ready'),
      (err: unknown) => {
        loadPromise = null
        setSourcesStatus('error')
        window.api
          .reportRendererError(
            `Failed to load sources: ${err instanceof Error ? err.message : String(err)}`,
            err instanceof Error ? err.stack : undefined
          )
          .catch(() => {})
        throw err
      }
    )
  }
  return loadPromise
}

async function boot(): Promise<void> {
  let loaded = await window.api.getSources()

  if (loaded.length === 0) {
    const legacy = migrateLegacyLocalStorageCredentials()
    if (legacy) {
      await window.api.saveSources([legacy])
      loaded = [legacy]
    }
  }

  applySources(loaded)

  if (loaded.length > 0) migrateLegacyScopedData(loaded[0].id)

  if (!activeSourceId || !loaded.some((s) => s.id === activeSourceId)) {
    applyActiveSourceId(loaded[0]?.id ?? null)
  }
}

// The status store above surfaces a failure to the UI; swallow it here so
// the module-load kick-off isn't also an unhandled rejection.
ensureSourcesLoaded().catch(() => {})

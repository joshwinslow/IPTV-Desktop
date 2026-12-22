import { app, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type {
  TmdbGenre,
  TmdbKeyStatus,
  TmdbKind,
  TmdbResult,
  TmdbSaveResult,
  TmdbSearchResult
} from '../shared/types'
import { writeFileAtomic } from './atomicWrite'
import { handle } from './ipcGuard'
import { logError } from './logger'
import {
  createTmdbClient,
  fetchCategory,
  TmdbNoKeyError,
  TmdbUnauthorizedError
} from './tmdbClient'
import { authHeaders, classifyAuthResponse, validateTmdbKeyInput, withKey } from './tmdbKey'
import {
  categoryKey,
  parseSearch,
  tmdbMediaType,
  validateCategoryDef,
  validateSearch
} from './tmdbPlan'

// TMDB integration (docs/plans/genres-and-ratings.md, Part 1): the user's API
// key, and the categories, searches and genre lists built on it.
//
// The key is the user's own, encrypted with safeStorage like source
// credentials, and never sent to the renderer: the Settings card only sends a
// key *in* (save) and gets a status back. Every TMDB request therefore runs
// here, through one rate-limited client (tmdbClient.ts).

const API = 'https://api.themoviedb.org/3'
const REQUEST_TIMEOUT_MS = 10_000

type StoredKey = {
  key: string
  /** Last time TMDB accepted the key. */
  validAt?: number
  /** Set when TMDB answered 401 to a request made with this key. */
  invalidAt?: number
}

function keyFilePath(): string {
  return join(app.getPath('userData'), 'tmdb-key.enc')
}

// undefined = not read from disk yet; null = no key saved.
let stored: StoredKey | null | undefined
// Not persisted: "TMDB was unreachable" only describes the last attempt.
let lastCheckUnreachable = false

async function readKey(): Promise<StoredKey | null> {
  if (stored !== undefined) return stored
  let encrypted: Buffer
  try {
    encrypted = await fs.readFile(keyFilePath())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') logError('Failed to read TMDB key', err)
    return (stored = null)
  }
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
    const decrypted = await safeStorage.decryptStringAsync(encrypted)
    const parsed = JSON.parse(decrypted.result) as StoredKey
    stored = typeof parsed?.key === 'string' && parsed.key ? parsed : null
    if (stored && decrypted.shouldReEncrypt) await writeKey(stored)
  } catch (err) {
    // An unreadable key is just "no key": it's optional and easy to re-enter.
    logError('Failed to decrypt TMDB key; treating it as unset', err)
    stored = null
  }
  return stored
}

async function writeKey(value: StoredKey): Promise<void> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error('OS-level secure storage is unavailable, so the key cannot be saved securely.')
  }
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(value))
  await writeFileAtomic(keyFilePath(), encrypted)
  stored = value
}

async function clearKey(): Promise<void> {
  await fs.rm(keyFilePath(), { force: true })
  stored = null
  lastCheckUnreachable = false
  await clearCategoryCache()
}

/** A 401 on any request: the key was revoked or regenerated since it was
    saved. Recorded like a failed Test, so status() reports it invalid. */
function markKeyInvalid(): void {
  const current = stored
  if (!current) return
  writeKey({ ...current, invalidAt: Date.now() }).catch((err) =>
    logError('Failed to record TMDB key as invalid', err)
  )
}

const client = createTmdbClient({
  fetch: (input, init) => fetch(input, init),
  getKey: async () => (await readKey())?.key ?? null,
  onUnauthorized: markKeyInvalid
})

// ── Category cache ────────────────────────────────────────────────────────
// Results per category on disk, so the TMDB tab renders instantly on later
// launches. Served stale-while-revalidate: a day-old ranking is still a good
// ranking, and a failed refresh keeps the last good one (stale-on-error).

const CATEGORY_TTL_MS = 24 * 60 * 60 * 1000
/** Entries nobody has asked for in this long (a removed category) are dropped. */
const PRUNE_AFTER_MS = 30 * 24 * 60 * 60 * 1000
const SAVE_DELAY_MS = 2000

type CacheEntry = { fetchedAt: number; usedAt: number; results: TmdbResult[] }

let cache: Map<string, CacheEntry> | undefined
const inFlight = new Map<string, Promise<TmdbResult[]>>()
let saveTimer: NodeJS.Timeout | undefined

function cacheFilePath(): string {
  return join(app.getPath('userData'), 'tmdb-categories.json')
}

async function loadCache(): Promise<Map<string, CacheEntry>> {
  if (cache) return cache
  const loaded = new Map<string, CacheEntry>()
  try {
    const parsed = JSON.parse(await fs.readFile(cacheFilePath(), 'utf8')) as {
      entries?: Record<string, CacheEntry>
    }
    const cutoff = Date.now() - PRUNE_AFTER_MS
    for (const [key, entry] of Object.entries(parsed.entries ?? {})) {
      if (Array.isArray(entry?.results) && entry.usedAt > cutoff) loaded.set(key, entry)
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      logError('Failed to read the TMDB category cache; starting empty', err)
    }
  }
  // Another call may have filled it while this one awaited the read.
  return (cache ??= loaded)
}

function scheduleSave(): void {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    const entries = Object.fromEntries(cache ?? [])
    writeFileAtomic(cacheFilePath(), JSON.stringify({ entries })).catch((err) =>
      logError('Failed to write the TMDB category cache', err)
    )
  }, SAVE_DELAY_MS)
}

async function clearCategoryCache(): Promise<void> {
  clearTimeout(saveTimer)
  cache = new Map()
  genreCache.clear()
  await fs.rm(cacheFilePath(), { force: true })
}

function refreshCategory(input: unknown): Promise<TmdbResult[]> {
  const def = validateCategoryDef(input)
  const key = categoryKey(def)
  const pending = inFlight.get(key)
  if (pending) return pending
  const request = (async () => {
    const results = await fetchCategory(client, def)
    const now = Date.now()
    ;(await loadCache()).set(key, { fetchedAt: now, usedAt: now, results })
    scheduleSave()
    return results
  })().finally(() => inFlight.delete(key))
  inFlight.set(key, request)
  return request
}

async function getCategory(input: unknown): Promise<TmdbResult[]> {
  const key = categoryKey(validateCategoryDef(input))
  const entry = (await loadCache()).get(key)
  if (!entry) return refreshCategory(input)
  entry.usedAt = Date.now()
  if (Date.now() - entry.fetchedAt > CATEGORY_TTL_MS) {
    refreshCategory(input).catch((err) => {
      // No key or a dead key isn't worth a log line per category.
      if (!(err instanceof TmdbNoKeyError || err instanceof TmdbUnauthorizedError)) {
        logError('Background refresh of a TMDB category failed; serving the cached one', err)
      }
    })
  }
  return entry.results
}

// ── Genres and search ─────────────────────────────────────────────────────

const genreCache = new Map<TmdbKind, { fetchedAt: number; genres: TmdbGenre[] }>()

async function getGenres(kind: unknown): Promise<TmdbGenre[]> {
  if (kind !== 'movie' && kind !== 'series') throw new Error('Invalid TMDB kind')
  const cached = genreCache.get(kind)
  if (cached && Date.now() - cached.fetchedAt < CATEGORY_TTL_MS) return cached.genres
  try {
    const json = (await client.get(`/genre/${tmdbMediaType(kind)}/list`)) as { genres?: unknown }
    const genres = (Array.isArray(json?.genres) ? json.genres : []).filter(
      (g): g is TmdbGenre =>
        Number.isInteger(g?.id) && typeof g?.name === 'string' && g.name.length > 0
    )
    genreCache.set(kind, { fetchedAt: Date.now(), genres })
    return genres
  } catch (err) {
    if (cached) return cached.genres
    throw err
  }
}

async function search(type: unknown, query: unknown): Promise<TmdbSearchResult[]> {
  const valid = validateSearch(type, query)
  const json = await client.get(`/search/${valid.type}`, { query: valid.query, page: '1' })
  return parseSearch(json, valid.type)
}

/** One `/authentication` request: TMDB's documented way to check a key. */
async function checkKey(key: string): Promise<'valid' | 'invalid' | 'unreachable'> {
  try {
    const response = await fetch(withKey(`${API}/authentication`, key), {
      headers: authHeaders(key),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    return classifyAuthResponse(response.status)
  } catch {
    return 'unreachable'
  }
}

async function status(): Promise<TmdbKeyStatus> {
  const current = await readKey()
  if (!current) return { hasKey: false }
  return {
    hasKey: true,
    // An invalid verdict newer than the last success wins.
    valid:
      current.invalidAt && (current.validAt ?? 0) < current.invalidAt ? false : !!current.validAt,
    checkedAt: Math.max(current.validAt ?? 0, current.invalidAt ?? 0) || undefined,
    unreachable: lastCheckUnreachable
  }
}

async function saveKey(input: unknown): Promise<TmdbSaveResult> {
  const key = validateTmdbKeyInput(input)
  const verdict = await checkKey(key)
  // Only a key TMDB accepted is stored, so a saved key always worked once.
  if (verdict !== 'valid') return { ok: false, reason: verdict }
  await writeKey({ key, validAt: Date.now() })
  lastCheckUnreachable = false
  return { ok: true }
}

async function testKey(): Promise<TmdbKeyStatus> {
  const current = await readKey()
  if (!current) return status()
  const verdict = await checkKey(current.key)
  // Unreachable isn't a verdict on the key: keep the last one.
  lastCheckUnreachable = verdict === 'unreachable'
  if (verdict === 'valid') await writeKey({ key: current.key, validAt: Date.now() })
  if (verdict === 'invalid') await writeKey({ ...current, invalidAt: Date.now() })
  return status()
}

export function registerTmdbService(): void {
  handle('tmdb:get-status', () => status())
  handle('tmdb:save-key', (_event, key: unknown) => saveKey(key))
  handle('tmdb:test-key', () => testKey())
  handle('tmdb:clear-key', () => clearKey())
  handle('tmdb:get-category', (_event, def: unknown) => getCategory(def))
  handle('tmdb:get-genres', (_event, kind: unknown) => getGenres(kind))
  handle('tmdb:search', (_event, type: unknown, query: unknown) => search(type, query))
}

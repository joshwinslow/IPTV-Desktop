import {
  ensureSourcesLoaded,
  getActiveSourceOrThrow,
  registerSourceMutationHandler,
  type XtreamSource
} from '@renderer/lib/sources'

// Shared plumbing for every player_api.php caller — live (xtream-service.ts)
// and VOD (vod-service.ts) alike. Both families hit the same endpoint with the
// same credentials against the same slow, request-capped panel, so they share
// one URL builder, one response cache, and one invalidation path rather than
// each growing their own.

export async function getCredentials(): Promise<XtreamSource> {
  await ensureSourcesLoaded()
  const source = getActiveSourceOrThrow()

  // Strip trailing slashes so `${baseUrl}/player_api.php` never produces `//`,
  // which the server 404s without CORS headers
  return { ...source, baseUrl: source.baseUrl.replace(/\/+$/, '') }
}

export function buildApiUrl(
  source: XtreamSource,
  action: string,
  extra?: Record<string, string>
): string {
  const url = new URL(`${source.baseUrl}/player_api.php`)
  url.searchParams.set('username', source.username)
  url.searchParams.set('password', source.password)
  url.searchParams.set('action', action)
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      url.searchParams.set(k, v)
    }
  }
  return url.toString()
}

/** One player_api action, parsed as JSON. */
export async function xtreamAction<T>(
  source: XtreamSource,
  action: string,
  params?: Record<string, string>
): Promise<T> {
  const response = await fetch(buildApiUrl(source, action, params), { method: 'GET' })
  if (!response.ok) throw new Error(`Xtream ${action} failed (HTTP ${response.status})`)
  return (await response.json()) as T
}

/**
 * Same as xtreamAction, but for the actions that are documented to return a
 * list. Panels are inconsistent here — an empty or unknown category can come
 * back as `false`, `null`, or an error object instead of `[]` — and every
 * caller would otherwise have to guard before mapping.
 */
export async function xtreamList<T>(
  source: XtreamSource,
  action: string,
  params?: Record<string, string>
): Promise<T[]> {
  const data = await xtreamAction<unknown>(source, action, params)
  return Array.isArray(data) ? (data as T[]) : []
}

// ── Response cache ────────────────────────────────────────────────────────
// The panel is slow and 503s past ~12 concurrent requests, while route loaders
// re-run on every navigation (the category detail route asks for the whole
// category list just to resolve one name). Serve from memory for a while,
// keyed per source id so switching sources never serves another source's data.

type CacheEntry = { fetchedAt: number; data: unknown }

const cache = new Map<string, CacheEntry>()
// Concurrent callers for the same key share one request rather than racing two
// at the panel — the category detail loader alone fires two of these in a
// Promise.all on every navigation.
const inFlight = new Map<string, Promise<unknown>>()

export const SHORT_TTL_MS = 5 * 60 * 1000
export const LONG_TTL_MS = 30 * 60 * 1000

/**
 * Memoized fetch keyed `sourceId:key`. `fetcher` receives the resolved active
 * source, so callers never touch credentials directly.
 */
export async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: (source: XtreamSource) => Promise<T>
): Promise<T> {
  const source = await getCredentials()
  const cacheKey = `${source.id}:${key}`

  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.fetchedAt < ttlMs) return cached.data as T

  const existing = inFlight.get(cacheKey)
  if (existing) return existing as Promise<T>

  const promise = fetcher(source)
    .then((data) => {
      // A source mutation between request and response drops this entry from
      // inFlight — don't repopulate a cache we were just told to invalidate.
      if (inFlight.get(cacheKey) === promise) {
        cache.set(cacheKey, { fetchedAt: Date.now(), data })
      }
      return data
    })
    .finally(() => {
      if (inFlight.get(cacheKey) === promise) inFlight.delete(cacheKey)
    })

  inFlight.set(cacheKey, promise)
  return promise
}

// A source's credentials changed or it was deleted — everything cached under
// it is dead weight (and, for a credentials change, stale).
registerSourceMutationHandler((sourceId) => {
  const prefix = `${sourceId}:`
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key)
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix)) inFlight.delete(key)
  }
})

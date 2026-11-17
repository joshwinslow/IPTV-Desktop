import { queryClient } from '@renderer/lib/queryClient'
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

/**
 * Playable stream URL: `/live|movie|series/{user}/{pass}/{id}.{ext}`. Each
 * segment is percent-encoded — a `/`, `#`, `?`, `%` or space in a password
 * would otherwise change the path or cut it short.
 */
export function buildStreamUrl(
  source: Pick<XtreamSource, 'baseUrl' | 'username' | 'password'>,
  kind: 'live' | 'movie' | 'series',
  id: string | number,
  ext: string
): string {
  const segments = [source.username, source.password, `${id}.${ext}`].map(encodeURIComponent)
  return `${source.baseUrl}/${kind}/${segments.join('/')}`
}

// A hung panel would otherwise leave a route on its pending screen forever.
// Generous because the bulk library calls move ~10 MB.
const REQUEST_TIMEOUT_MS = 30_000
const RETRY_DELAY_MS = 1_500
// The gateway-ish statuses the panel returns when it's briefly over its
// concurrency cap — worth one more try. Anything else (401, 404) won't change.
const RETRYABLE_STATUS = new Set([502, 503, 504])

/**
 * GET with a timeout and one retry after a short pause on a network error or
 * a 502/503/504. A timeout is not retried: a panel that took 30 s to not
 * answer won't do better on the second try.
 */
export async function fetchWithRetry(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= 1
    let response: Response
    try {
      response = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch (err) {
      if (last || (err instanceof DOMException && err.name === 'TimeoutError')) throw err
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
      continue
    }
    if (last || !RETRYABLE_STATUS.has(response.status)) return response
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
  }
}

/** One player_api action, parsed as JSON. */
export async function xtreamAction<T>(
  source: XtreamSource,
  action: string,
  params?: Record<string, string>
): Promise<T> {
  const response = await fetchWithRetry(buildApiUrl(source, action, params))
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
//
// Backed by the app's shared QueryClient rather than a private map, so there
// is exactly one cache: fetchQuery gives the TTL (staleTime) and shares one
// in-flight request between concurrent callers — a hover preload racing the
// click, or the category detail loader's Promise.all — and everything a
// source owns lives under ['source', id] for one-call invalidation.

export const SHORT_TTL_MS = 5 * 60 * 1000
export const LONG_TTL_MS = 30 * 60 * 1000

/**
 * Memoized fetch keyed under the active source. `fetcher` receives the
 * resolved source, so callers never touch credentials directly.
 */
export async function cachedFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: (source: XtreamSource) => Promise<T>
): Promise<T> {
  const source = await getCredentials()
  return queryClient.fetchQuery({
    queryKey: ['source', source.id, key],
    queryFn: () => fetcher(source),
    staleTime: ttlMs,
    // Loader-driven queries usually have no observer, so the default 5-minute
    // gcTime would evict a long-TTL entry before it ever went stale.
    gcTime: Math.max(ttlMs, 5 * 60 * 1000)
  })
}

// A source's credentials changed or it was deleted — everything cached under
// it is dead weight (and, for a credentials change, stale). Removing the query
// also means an in-flight response for it can't repopulate the cache.
registerSourceMutationHandler((sourceId) => {
  queryClient.removeQueries({ queryKey: ['source', sourceId] })
})

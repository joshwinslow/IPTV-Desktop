import type { TmdbCategoryDef, TmdbResult } from '../shared/types'
import { authHeaders, withKey } from './tmdbKey'
import { mergePages, pagesToFetch, parseCollection, parsePage, planCategory } from './tmdbPlan'

// The TMDB HTTP client: one pacing queue for every request, retries on 429,
// and a distinct error for 401 so the caller can mark the key invalid. No
// electron imports (fetch, the key and the clock are injected), so it's tested
// with a fake fetch.

const API = 'https://api.themoviedb.org/3'

/** TMDB documents its ceiling as "somewhere in the 40 requests per second
    range", per IP; stay well under it. */
const DEFAULT_RATE_PER_SEC = 30
const DEFAULT_CONCURRENCY = 10
const REQUEST_TIMEOUT_MS = 15_000
const MAX_ATTEMPTS = 4
const DEFAULT_RETRY_AFTER_SECS = 2
const MAX_RETRY_AFTER_SECS = 30

export class TmdbNoKeyError extends Error {
  constructor() {
    super('No TMDB key is set')
  }
}

export class TmdbUnauthorizedError extends Error {
  constructor() {
    super('TMDB rejected the key (401)')
  }
}

export type TmdbClientDeps = {
  fetch: typeof fetch
  getKey: () => Promise<string | null>
  /** Called on a 401: the key stopped working (revoked or regenerated). */
  onUnauthorized: () => void
  ratePerSec?: number
  concurrency?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export type TmdbClient = {
  get: (path: string, params?: Record<string, string>) => Promise<unknown>
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function createTmdbClient(deps: TmdbClientDeps): TmdbClient {
  const interval = 1000 / (deps.ratePerSec ?? DEFAULT_RATE_PER_SEC)
  const concurrency = deps.concurrency ?? DEFAULT_CONCURRENCY
  const now = deps.now ?? Date.now
  const sleep = deps.sleep ?? defaultSleep

  // Concurrency: a released slot is handed straight to the next waiter, so
  // nothing can slip in between and exceed the cap.
  let active = 0
  const waiters: Array<() => void> = []
  const acquire = async (): Promise<void> => {
    if (active < concurrency) {
      active++
      return
    }
    await new Promise<void>((resolve) => waiters.push(resolve))
  }
  const release = (): void => {
    const next = waiters.shift()
    if (next) next()
    else active--
  }

  // Pacing: request starts are spaced `interval` apart, whatever the
  // concurrency, which is what keeps a 1,000-page refresh under the limit.
  let nextStart = 0
  const pace = async (): Promise<void> => {
    const t = now()
    const wait = Math.max(0, nextStart - t)
    nextStart = Math.max(t, nextStart) + interval
    if (wait > 0) await sleep(wait)
  }

  async function get(path: string, params: Record<string, string> = {}): Promise<unknown> {
    const key = await deps.getKey()
    if (!key) throw new TmdbNoKeyError()
    const query = new URLSearchParams(params).toString()
    const url = withKey(`${API}${path}${query ? `?${query}` : ''}`, key)

    for (let attempt = 1; ; attempt++) {
      await acquire()
      let response: Response
      try {
        await pace()
        response = await deps.fetch(url, {
          headers: authHeaders(key),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        })
      } finally {
        release()
      }

      if (response.status === 429 && attempt < MAX_ATTEMPTS) {
        const header = Number(response.headers.get('retry-after'))
        const secs = Number.isFinite(header) && header > 0 ? header : DEFAULT_RETRY_AFTER_SECS
        await sleep(Math.min(secs, MAX_RETRY_AFTER_SECS) * 1000)
        continue
      }
      if (response.status === 401) {
        deps.onUnauthorized()
        throw new TmdbUnauthorizedError()
      }
      // The status only: the URL carries a v3 key.
      if (!response.ok) throw new Error(`TMDB request failed: HTTP ${response.status} (${path})`)
      return response.json()
    }
  }

  return { get }
}

/** Every result of a category, in TMDB's order, up to its page cap. */
export async function fetchCategory(
  client: TmdbClient,
  def: TmdbCategoryDef
): Promise<TmdbResult[]> {
  const plan = planCategory(def)
  if (plan.shape === 'collection') return parseCollection(await client.get(plan.path, plan.params))

  const first = parsePage(await client.get(plan.path, { ...plan.params, page: '1' }))
  const pageCount = pagesToFetch(first.totalPages, plan.maxPages)
  const rest = await Promise.all(
    Array.from({ length: pageCount - 1 }, async (_, i) => {
      const page = await client.get(plan.path, { ...plan.params, page: String(i + 2) })
      return parsePage(page).results
    })
  )
  return mergePages([first.results, ...rest])
}

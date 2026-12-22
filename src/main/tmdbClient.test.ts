import { describe, expect, it, vi } from 'vitest'
import {
  createTmdbClient,
  fetchCategory,
  TmdbNoKeyError,
  TmdbUnauthorizedError,
  type TmdbClient
} from './tmdbClient'

const KEY = '0123456789abcdef0123456789abcdef'

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers })
}

function setup(responder: (url: URL) => Response): {
  client: TmdbClient
  urls: URL[]
  sleeps: number[]
  onUnauthorized: ReturnType<typeof vi.fn>
} {
  const urls: URL[] = []
  const sleeps: number[] = []
  const onUnauthorized = vi.fn()
  const client = createTmdbClient({
    fetch: (async (input: string) => {
      const url = new URL(input)
      urls.push(url)
      return responder(url)
    }) as typeof fetch,
    getKey: async () => KEY,
    onUnauthorized,
    ratePerSec: 1000,
    sleep: async (ms) => void sleeps.push(ms)
  })
  return { client, urls, sleeps, onUnauthorized }
}

describe('createTmdbClient', () => {
  it('sends the key and params', async () => {
    const { client, urls } = setup(() => json({ ok: true }))
    await client.get('/search/keyword', { query: 'heist', page: '1' })
    expect(urls[0].pathname).toBe('/3/search/keyword')
    expect(urls[0].searchParams.get('query')).toBe('heist')
    expect(urls[0].searchParams.get('api_key')).toBe(KEY)
  })

  it('waits out a 429 and retries', async () => {
    let calls = 0
    const { client, sleeps } = setup(() =>
      ++calls === 1 ? json({}, 429, { 'retry-after': '3' }) : json({ done: true })
    )
    expect(await client.get('/movie/popular')).toEqual({ done: true })
    expect(calls).toBe(2)
    expect(sleeps).toContain(3000)
  })

  it('reports a 401 and throws a distinct error', async () => {
    const { client, onUnauthorized } = setup(() => json({}, 401))
    await expect(client.get('/movie/popular')).rejects.toBeInstanceOf(TmdbUnauthorizedError)
    expect(onUnauthorized).toHaveBeenCalledOnce()
  })

  it('throws without the URL (it carries the key) on other failures', async () => {
    const { client } = setup(() => json({}, 503))
    await expect(client.get('/movie/popular')).rejects.toThrow(/HTTP 503 \(\/movie\/popular\)/)
    await expect(client.get('/movie/popular')).rejects.not.toThrow(KEY)
  })

  it('refuses to run with no key', async () => {
    const client = createTmdbClient({
      fetch: vi.fn() as unknown as typeof fetch,
      getKey: async () => null,
      onUnauthorized: () => {}
    })
    await expect(client.get('/x')).rejects.toBeInstanceOf(TmdbNoKeyError)
  })

  it('never runs more requests at once than the cap', async () => {
    let active = 0
    let peak = 0
    const client = createTmdbClient({
      fetch: (async () => {
        peak = Math.max(peak, ++active)
        await new Promise((r) => setTimeout(r, 1))
        active--
        return json({})
      }) as unknown as typeof fetch,
      getKey: async () => KEY,
      onUnauthorized: () => {},
      ratePerSec: 100000,
      concurrency: 3
    })
    await Promise.all(Array.from({ length: 12 }, () => client.get('/x')))
    expect(peak).toBe(3)
  })
})

describe('fetchCategory', () => {
  it('fetches pages up to the cap and merges them in order', async () => {
    const { client, urls } = setup((url) => {
      const page = Number(url.searchParams.get('page'))
      return json({ total_pages: 80, results: [{ id: page, vote_average: 7, vote_count: 10 }] })
    })
    const results = await fetchCategory(client, {
      kind: 'movie',
      source: { type: 'genre', genreId: 18 }
    })
    expect(urls).toHaveLength(25)
    expect(results.map((r) => r.id)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
  })

  it('stops at total_pages when that is smaller', async () => {
    const { client, urls } = setup(() => json({ total_pages: 2, results: [] }))
    await fetchCategory(client, { kind: 'series', source: { type: 'chart', chart: 'popular' } })
    expect(urls).toHaveLength(2)
  })
})

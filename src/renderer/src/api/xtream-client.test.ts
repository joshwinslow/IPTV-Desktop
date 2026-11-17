import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

// sources.ts reads localStorage at import.
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

let client: typeof import('./xtream-client')
beforeAll(async () => {
  client = await import('./xtream-client')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })
})

describe('buildStreamUrl', () => {
  it('percent-encodes credentials and id', () => {
    const source = { baseUrl: 'http://panel:8080', username: 'bob smith', password: 'p/#?%x' }
    expect(client.buildStreamUrl(source, 'movie', 12, 'mkv')).toBe(
      'http://panel:8080/movie/bob%20smith/p%2F%23%3F%25x/12.mkv'
    )
    expect(new URL(client.buildStreamUrl(source, 'live', 1, 'm3u8')).pathname).toBe(
      '/live/bob%20smith/p%2F%23%3F%25x/1.m3u8'
    )
  })

  it('leaves plain credentials unchanged', () => {
    const source = { baseUrl: 'http://p', username: 'u1', password: 'abc123' }
    expect(client.buildStreamUrl(source, 'series', 'e9', 'mp4')).toBe(
      'http://p/series/u1/abc123/e9.mp4'
    )
  })
})

describe('fetchWithRetry', () => {
  const ok = (status = 200): Response => new Response('{}', { status })

  async function run(fetchMock: ReturnType<typeof vi.fn>): Promise<Response> {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', fetchMock)
    const promise = client.fetchWithRetry('http://p/x')
    promise.catch(() => {})
    await vi.runAllTimersAsync()
    return promise
  }

  it('returns a success without retrying', async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok())
    expect((await run(fetchMock)).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries once on 503, then returns whatever comes back', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(ok(503)).mockResolvedValueOnce(ok(503))
    expect((await run(fetchMock)).status).toBe(503)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('retries a network error once', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue(ok())
    expect((await run(fetchMock)).status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not retry 404 or a timeout', async () => {
    const notFound = vi.fn().mockResolvedValue(ok(404))
    expect((await run(notFound)).status).toBe(404)
    expect(notFound).toHaveBeenCalledTimes(1)

    const timeout = vi.fn().mockRejectedValue(new DOMException('timed out', 'TimeoutError'))
    await expect(run(timeout)).rejects.toThrow('timed out')
    expect(timeout).toHaveBeenCalledTimes(1)
  })
})

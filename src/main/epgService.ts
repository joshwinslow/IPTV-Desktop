import type { EpgProgram, EpgRequest } from '../shared/types'
import { drainProgrammes, finalizeIndex, type EpgIndex } from './xmltv'
import { handle } from './ipcGuard'

// Bulk EPG via xtream's xmltv.php: one request returns the guide for every
// channel (~16 MB gzipped for ~280k programmes), unlike player_api.php's
// per-stream actions which 503 past ~12 concurrent requests. Parsed here in
// the main process so the 90 MB decompressed XML never crosses into the
// renderer — only the requested channels' programmes go over IPC.

type CacheEntry = {
  fetchedAt: number
  byChannel: EpgIndex
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000

// A healthy download finishes in ~4s, so a connection that goes this long
// without delivering a byte has stalled. Without this, a hung panel would
// hold the in-flight promise (and every guide request queued behind it) until
// Node's own ~5 minute socket timeouts fire.
const STALL_TIMEOUT_MS = 30_000

// Programmes far outside the display window are dropped at parse time rather
// than held for the panel's full multi-day guide. The renderer only ever
// requests `now .. now + 24h` (EPG_WINDOW_HOURS in xtream-service.ts), and
// this index is served for up to CACHE_TTL_MS after download, so anything
// that could ever be requested during this cache's lifetime falls inside
// `downloadTime .. downloadTime + 24h + 12h`. Keep in sync with those two
// constants if either changes.
const RETAIN_HOURS = 36

// Each entry is tens of MB. Keys are per source, and a deleted or edited
// source's entry would otherwise sit here until quit.
const MAX_CACHE_ENTRIES = 3

const cache = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<CacheEntry>>()

async function downloadEpg(baseUrl: string, username: string, password: string): Promise<EpgIndex> {
  const url = new URL(`${baseUrl}/xmltv.php`)
  url.searchParams.set('username', username)
  url.searchParams.set('password', password)

  // Re-armed on every chunk, so it bounds idle time rather than total time —
  // a slow-but-moving download is never cut off.
  const controller = new AbortController()
  let stallTimer: NodeJS.Timeout | undefined
  const armStallTimer = (): void => {
    clearTimeout(stallTimer)
    stallTimer = setTimeout(() => controller.abort(), STALL_TIMEOUT_MS)
  }

  const byChannel: EpgIndex = new Map()
  armStallTimer()
  try {
    const response = await fetch(url.toString(), { signal: controller.signal })
    if (!response.ok || !response.body) {
      throw new Error(`xmltv.php responded with ${response.status}`)
    }

    const decoder = new TextDecoder()
    const reader = response.body.getReader()
    let buffer = ''

    while (true) {
      armStallTimer()
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      buffer = drainProgrammes(buffer, byChannel)
    }
    drainProgrammes(buffer + decoder.decode(), byChannel)
  } finally {
    clearTimeout(stallTimer)
  }

  return finalizeIndex(byChannel, Math.floor(Date.now() / 1000), RETAIN_HOURS)
}

async function getEpgIndex(
  baseUrl: string,
  username: string,
  password: string
): Promise<CacheEntry> {
  const key = `${baseUrl}|${username}`
  const cached = cache.get(key)
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached

  let pending = inFlight.get(key)
  if (!pending) {
    pending = downloadEpg(baseUrl, username, password)
      .then((byChannel) => {
        const entry: CacheEntry = { fetchedAt: Date.now(), byChannel }
        cache.set(key, entry)
        while (cache.size > MAX_CACHE_ENTRIES) {
          let oldestKey: string | undefined
          let oldest = Infinity
          for (const [k, v] of cache) {
            if (v.fetchedAt < oldest) [oldestKey, oldest] = [k, v.fetchedAt]
          }
          cache.delete(oldestKey!)
        }
        return entry
      })
      .finally(() => inFlight.delete(key))
    inFlight.set(key, pending)
  }

  try {
    return await pending
  } catch (err) {
    // Serve an expired guide over no guide at all
    if (cached) return cached
    throw err
  }
}

export function registerEpgService(): void {
  handle('epg:get-programs', async (_event, request: EpgRequest) => {
    const { baseUrl, username, password, channelIds, windowStart, windowEnd } = request
    const entry = await getEpgIndex(baseUrl.replace(/\/+$/, ''), username, password)

    const result: Record<string, EpgProgram[]> = {}
    for (const channelId of channelIds) {
      const programs = entry.byChannel.get(channelId)
      if (!programs) continue
      const windowed =
        windowStart !== undefined && windowEnd !== undefined
          ? programs.filter((p) => p.stop_timestamp > windowStart && p.start_timestamp < windowEnd)
          : programs
      if (windowed.length) result[channelId] = windowed
    }
    return result
  })
}

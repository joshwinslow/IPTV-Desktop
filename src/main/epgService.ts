import { ipcMain } from 'electron'
import type { EpgProgram, EpgRequest } from '../shared/types'

// Bulk EPG via xtream's xmltv.php: one request returns the guide for every
// channel (~16 MB gzipped for ~280k programmes), unlike player_api.php's
// per-stream actions which 503 past ~12 concurrent requests. Parsed here in
// the main process so the 90 MB decompressed XML never crosses into the
// renderer — only the requested channels' programmes go over IPC.

type EpgIndex = Map<string, EpgProgram[]>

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

const cache = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<CacheEntry>>()

// XMLTV timestamps look like "20260707140000 +0000"
function parseXmltvTimestamp(raw: string): number {
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/)
  if (!m) return 0
  const [, y, mo, d, h, mi, s, sign, offH, offM] = m
  let ts = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) / 1000
  if (sign) {
    ts -= (sign === '+' ? 1 : -1) * (+offH * 3600 + +offM * 60)
  }
  return ts
}

function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

// Precompiled — these run for every attribute/element of ~280k programmes
// per download, and constructing the RegExp per call dominated parse time.
const CHANNEL_ATTR_RE = /channel="([^"]*)"/
const START_ATTR_RE = /start="([^"]*)"/
const STOP_ATTR_RE = /stop="([^"]*)"/
const TITLE_RE = /<title[^>]*>([\s\S]*?)<\/title>/
const DESC_RE = /<desc[^>]*>([\s\S]*?)<\/desc>/

// Match results are V8 "sliced strings": views that keep the entire parent
// network chunk alive. Cached for 12h across ~280k programmes, that pinned
// ~150 MB of raw XML in the main process (measured). Round-tripping through a
// Buffer forces an independent copy so each chunk can be collected.
function detach(s: string): string {
  return Buffer.from(s).toString()
}

function readAttr(tag: string, re: RegExp): string | null {
  const m = tag.match(re)
  return m ? m[1] : null
}

function readInnerText(body: string, re: RegExp): string {
  const m = body.match(re)
  return m ? detach(decodeXmlEntities(m[1])) : ''
}

function parseProgramme(block: string, byChannel: EpgIndex): void {
  const tagEnd = block.indexOf('>')
  if (tagEnd === -1) return
  const tag = block.slice(0, tagEnd)
  const channel = readAttr(tag, CHANNEL_ATTR_RE)
  const start = readAttr(tag, START_ATTR_RE)
  const stop = readAttr(tag, STOP_ATTR_RE)
  if (!channel || !start || !stop) return

  const body = block.slice(tagEnd + 1)
  const program: EpgProgram = {
    start_timestamp: parseXmltvTimestamp(start),
    stop_timestamp: parseXmltvTimestamp(stop),
    title: readInnerText(body, TITLE_RE),
    description: readInnerText(body, DESC_RE)
  }

  let list = byChannel.get(channel)
  // Only the first occurrence becomes the Map key; later lookups retain nothing.
  if (!list) byChannel.set(detach(channel), (list = []))
  list.push(program)
}

// Consume every complete <programme>…</programme> in the buffer and return
// the unconsumed tail (a programme may be split across network chunks).
function drainProgrammes(buffer: string, byChannel: EpgIndex): string {
  let pos = 0
  while (true) {
    const open = buffer.indexOf('<programme', pos)
    if (open === -1) {
      // Keep a tag-length tail in case "<programme" itself straddles chunks
      return buffer.slice(Math.max(pos, buffer.length - 16))
    }
    const close = buffer.indexOf('</programme>', open)
    if (close === -1) return buffer.slice(open)
    parseProgramme(buffer.slice(open, close), byChannel)
    pos = close + '</programme>'.length
  }
}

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

  // Some panels emit overlapping <programme> entries per channel — exact
  // duplicates (same start) but also entries that merely overlap with
  // different starts (e.g. two source feeds stitched together badly). A
  // plain "same start as previous" check only caught the former, leaving
  // the latter to render as overlapping blocks in the guide's timeline.
  // Sort then greedily keep only non-overlapping programmes, earliest start
  // wins. Also drop anything outside RETAIN_HOURS here — a channel whose
  // remaining programmes are all out of range is removed entirely so it
  // doesn't sit in the map for nothing.
  const minTs = Math.floor(Date.now() / 1000)
  const maxTs = minTs + RETAIN_HOURS * 3600
  for (const [channel, programs] of byChannel) {
    programs.sort((a, b) => a.start_timestamp - b.start_timestamp)
    const deduped: EpgProgram[] = []
    for (const p of programs) {
      const last = deduped[deduped.length - 1]
      if (last && p.start_timestamp < last.stop_timestamp) continue
      deduped.push(p)
    }
    const windowed = deduped.filter((p) => p.stop_timestamp > minTs && p.start_timestamp < maxTs)
    if (windowed.length) {
      byChannel.set(channel, windowed)
    } else {
      byChannel.delete(channel)
    }
  }
  return byChannel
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
  ipcMain.handle('epg:get-programs', async (_event, request: EpgRequest) => {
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

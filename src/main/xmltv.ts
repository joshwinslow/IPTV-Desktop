import type { EpgProgram } from '../shared/types'

// Pure XMLTV parsing for epgService.ts, kept free of Electron so it can be
// unit tested.

export type EpgIndex = Map<string, EpgProgram[]>

// XMLTV timestamps look like "20260707140000 +0000"
export function parseXmltvTimestamp(raw: string): number {
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?/)
  if (!m) return 0
  const [, y, mo, d, h, mi, s, sign, offH, offM] = m
  let ts = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) / 1000
  if (sign) {
    ts -= (sign === '+' ? 1 : -1) * (+offH * 3600 + +offM * 60)
  }
  return ts
}

// An out-of-range numeric entity (&#99999999;) makes fromCodePoint throw a
// RangeError, which would fail the whole guide download over one character.
function codePoint(n: number): string {
  return n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
}

export function decodeXmlEntities(text: string): string {
  if (!text.includes('&')) return text
  return text
    .replace(/&#(\d+);/g, (_, n) => codePoint(+n))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => codePoint(parseInt(n, 16)))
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

export function parseProgramme(block: string, byChannel: EpgIndex): void {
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

const MAX_UNDRAINED_CHARS = 4 * 1024 * 1024

// Consume every complete <programme>…</programme> in the buffer and return
// the unconsumed tail (a programme may be split across network chunks).
export function drainProgrammes(buffer: string, byChannel: EpgIndex): string {
  let pos = 0
  while (true) {
    const open = buffer.indexOf('<programme', pos)
    if (open === -1) {
      // Keep a tag-length tail in case "<programme" itself straddles chunks
      return buffer.slice(Math.max(pos, buffer.length - 16))
    }
    const close = buffer.indexOf('</programme>', open)
    if (close === -1) {
      // A real programme is a few hundred bytes. A tail this large means the
      // closing tag is never coming (malformed feed) — drop it rather than
      // let the buffer grow with the rest of the download.
      return buffer.length - open > MAX_UNDRAINED_CHARS ? '' : buffer.slice(open)
    }
    parseProgramme(buffer.slice(open, close), byChannel)
    pos = close + '</programme>'.length
  }
}

// Some panels emit overlapping <programme> entries per channel — exact
// duplicates (same start) but also entries that merely overlap with
// different starts (e.g. two source feeds stitched together badly). A
// plain "same start as previous" check only caught the former, leaving
// the latter to render as overlapping blocks in the guide's timeline.
// Sort then greedily keep only non-overlapping programmes, earliest start
// wins. Also drop anything outside `nowSecs .. nowSecs + retainHours` — a
// channel whose remaining programmes are all out of range is removed
// entirely so it doesn't sit in the map for nothing.
export function finalizeIndex(byChannel: EpgIndex, nowSecs: number, retainHours: number): EpgIndex {
  const maxTs = nowSecs + retainHours * 3600
  for (const [channel, programs] of byChannel) {
    programs.sort((a, b) => a.start_timestamp - b.start_timestamp)
    const deduped: EpgProgram[] = []
    for (const p of programs) {
      const last = deduped[deduped.length - 1]
      if (last && p.start_timestamp < last.stop_timestamp) continue
      deduped.push(p)
    }
    const windowed = deduped.filter((p) => p.stop_timestamp > nowSecs && p.start_timestamp < maxTs)
    if (windowed.length) {
      byChannel.set(channel, windowed)
    } else {
      byChannel.delete(channel)
    }
  }
  return byChannel
}

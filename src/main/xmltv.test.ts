import { describe, expect, it } from 'vitest'
import {
  decodeXmlEntities,
  drainProgrammes,
  finalizeIndex,
  parseXmltvTimestamp,
  type EpgIndex
} from './xmltv'

const programme = (channel: string, start: string, stop: string, title: string): string =>
  `<programme start="${start}" stop="${stop}" channel="${channel}"><title lang="en">${title}</title><desc>d</desc></programme>`

describe('parseXmltvTimestamp', () => {
  it('parses UTC', () => {
    expect(parseXmltvTimestamp('20260707140000 +0000')).toBe(Date.UTC(2026, 6, 7, 14) / 1000)
  })

  it('applies positive and negative offsets', () => {
    const utc = Date.UTC(2026, 6, 7, 14) / 1000
    expect(parseXmltvTimestamp('20260707160000 +0200')).toBe(utc)
    expect(parseXmltvTimestamp('20260707093000 -0430')).toBe(utc)
  })

  it('treats a missing offset as UTC and garbage as 0', () => {
    expect(parseXmltvTimestamp('20260707140000')).toBe(Date.UTC(2026, 6, 7, 14) / 1000)
    expect(parseXmltvTimestamp('nope')).toBe(0)
  })
})

describe('decodeXmlEntities', () => {
  it('decodes named and numeric entities, &amp; last', () => {
    expect(decodeXmlEntities('Tom &amp; Jerry &lt;3 &quot;hi&quot; &apos;x&apos;')).toBe(
      `Tom & Jerry <3 "hi" 'x'`
    )
    expect(decodeXmlEntities('caf&#233; &#x1F600;')).toBe('café 😀')
    expect(decodeXmlEntities('&amp;lt;')).toBe('&lt;')
  })

  it('drops out-of-range code points instead of throwing', () => {
    expect(decodeXmlEntities('a&#99999999;b&#x110000;c')).toBe('abc')
  })
})

describe('drainProgrammes', () => {
  it('parses a programme split across two chunks', () => {
    const xml = programme(
      'ch.1',
      '20260707140000 +0000',
      '20260707150000 +0000',
      'News &amp; Weather'
    )
    const index: EpgIndex = new Map()
    const cut = 37
    let buffer = drainProgrammes(xml.slice(0, cut), index)
    expect(index.size).toBe(0)
    buffer = drainProgrammes(buffer + xml.slice(cut), index)
    expect(index.get('ch.1')).toEqual([
      {
        start_timestamp: Date.UTC(2026, 6, 7, 14) / 1000,
        stop_timestamp: Date.UTC(2026, 6, 7, 15) / 1000,
        title: 'News & Weather',
        description: 'd'
      }
    ])
    expect(buffer.length).toBeLessThanOrEqual(16)
  })

  it('keeps a straddling "<programme" tag in the tail', () => {
    const xml = programme('a', '20260707140000 +0000', '20260707150000 +0000', 'T')
    const index: EpgIndex = new Map()
    const tail = drainProgrammes('<tv>' + xml.slice(0, 5), index)
    drainProgrammes(tail + xml.slice(5), index)
    expect(index.get('a')).toHaveLength(1)
  })
})

describe('drainProgrammes, malformed', () => {
  it('discards an unterminated programme over 4 MB', () => {
    const index: EpgIndex = new Map()
    const huge = '<programme channel="a">' + 'x'.repeat(4 * 1024 * 1024 + 10)
    expect(drainProgrammes(huge, index)).toBe('')
  })
})

describe('finalizeIndex', () => {
  const now = 1_000_000
  const p = (
    start: number,
    stop: number,
    title = 't'
  ): {
    start_timestamp: number
    stop_timestamp: number
    title: string
    description: string
  } => ({ start_timestamp: now + start, stop_timestamp: now + stop, title, description: '' })

  it('sorts and drops overlapping programmes, earliest start wins', () => {
    const index: EpgIndex = new Map([
      [
        'a',
        [p(3600, 7200, 'second'), p(0, 3600, 'first'), p(0, 3600, 'dup'), p(1800, 5400, 'overlap')]
      ]
    ])
    finalizeIndex(index, now, 36)
    expect(index.get('a')!.map((x) => x.title)).toEqual(['first', 'second'])
  })

  it('keeps only programmes inside now .. now + retainHours, removing empty channels', () => {
    const index: EpgIndex = new Map([
      ['a', [p(-7200, -3600, 'past'), p(-60, 60, 'airing'), p(37 * 3600, 38 * 3600, 'far')]],
      ['b', [p(-7200, -3600)]]
    ])
    finalizeIndex(index, now, 36)
    expect(index.get('a')!.map((x) => x.title)).toEqual(['airing'])
    expect(index.has('b')).toBe(false)
  })
})

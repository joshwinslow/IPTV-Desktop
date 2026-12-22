import { beforeAll, describe, expect, it, vi } from 'vitest'
import { backdropSource, posterSource } from './tmdbImage'
import { formatClock, formatRuntime } from './duration'
import { needsProxy } from './mediaProxy'
import { ROW_LIMIT, sampleRow } from './vodRows'
import type { Stream } from '@renderer/api/xtream-service'

// vodSort and guideSort read localStorage at import.
const storage = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k)
})

let sortVodItems: typeof import('./vodSort').sortVodItems
let vodSort: typeof import('./vodSort')
let sortStreams: typeof import('./guideSort').sortStreams
beforeAll(async () => {
  vodSort = await import('./vodSort')
  ;({ sortVodItems } = vodSort)
  ;({ sortStreams } = await import('./guideSort'))
})

describe('tmdbImage', () => {
  const tmdb = 'https://image.tmdb.org/t/p/w600_and_h900_bestv2/abc.jpg'

  it('builds a poster srcset from a TMDB URL', () => {
    expect(posterSource(tmdb)).toEqual({
      src: 'https://image.tmdb.org/t/p/w342/abc.jpg',
      srcSet: [185, 342, 500, 780]
        .map((w) => `https://image.tmdb.org/t/p/w${w}/abc.jpg ${w}w`)
        .join(', ')
    })
    expect(backdropSource(tmdb).src).toBe('https://image.tmdb.org/t/p/w1280/abc.jpg')
  })

  it('passes other hosts through', () => {
    expect(posterSource('http://panel/x.jpg')).toEqual({ src: 'http://panel/x.jpg' })
  })
})

describe('duration', () => {
  it('formatRuntime', () => {
    expect(formatRuntime(6420)).toBe('1h 47m')
    expect(formatRuntime(2280)).toBe('38m')
    expect(formatRuntime(3600)).toBe('1h')
    expect(formatRuntime(0)).toBe('')
    expect(formatRuntime(NaN)).toBe('')
  })

  it('formatClock pads to the total width', () => {
    expect(formatClock(247)).toBe('4:07')
    expect(formatClock(247, 4000)).toBe('0:04:07')
    expect(formatClock(3847)).toBe('1:04:07')
    expect(formatClock(-5)).toBe('0:00')
  })
})

describe('needsProxy', () => {
  it('plays mp4/m4v/mov with safe audio directly', () => {
    expect(needsProxy('mp4', 'aac')).toBe(false)
    expect(needsProxy('MOV')).toBe(false)
  })

  it('proxies other containers and Dolby/DTS audio', () => {
    expect(needsProxy('mkv', 'aac')).toBe(true)
    expect(needsProxy(undefined)).toBe(true)
    expect(needsProxy('mp4', 'EAC3')).toBe(true)
    expect(needsProxy('mp4', 'ac3')).toBe(true)
  })
})

describe('sampleRow', () => {
  it('orders newest year, then rating, then title, capped at ROW_LIMIT', () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ i }))
    const row = sampleRow(
      items,
      ({ i }) =>
        ({
          id: i,
          title: `T${String(i).padStart(2, '0')}`,
          year: i === 5 ? 2030 : 2000,
          rating: i === 7 ? 9 : undefined
        }) as never
    )
    expect(row).toHaveLength(ROW_LIMIT)
    expect(row[0].title).toBe('T05')
    expect(row[1].title).toBe('T07')
    expect(row[2].title).toBe('T00')
  })
})

describe('sortVodItems', () => {
  const items = [
    { title: 'b', year: 2001, rating: 5 },
    { title: 'a', year: undefined, rating: 9 },
    { title: 'c', year: 2010, rating: undefined }
  ]

  it('title mode uses a natural collator', () => {
    expect(sortVodItems([{ title: 'T10' }, { title: 't2' }], 'title').map((x) => x.title)).toEqual([
      't2',
      'T10'
    ])
  })

  it('newest and rating put missing values last and do not mutate', () => {
    const copy = [...items]
    expect(sortVodItems(items, 'newest').map((x) => x.title)).toEqual(['c', 'b', 'a'])
    expect(sortVodItems(items, 'rating').map((x) => x.title)).toEqual(['a', 'b', 'c'])
    expect(items).toEqual(copy)
  })

  it('reversed flips the primary key but keeps missing values last', () => {
    expect(sortVodItems(items, 'title', true).map((x) => x.title)).toEqual(['c', 'b', 'a'])
    expect(sortVodItems(items, 'newest', true).map((x) => x.title)).toEqual(['b', 'c', 'a'])
    expect(sortVodItems(items, 'rating', true).map((x) => x.title)).toEqual(['b', 'a', 'c'])
  })
})

describe('vodSort scopes', () => {
  it('TMDB grids default to highest rated, provider grids to A to Z', () => {
    expect(vodSort.getVodSortState(vodSort.vodSortScope('movie', true))).toEqual({
      mode: 'rating',
      reversed: false
    })
    expect(vodSort.getVodSortState(vodSort.vodSortScope('series', false))).toEqual({
      mode: 'title',
      reversed: false
    })
  })

  it('remembers TMDB and provider choices separately', () => {
    vodSort.setVodSortMode('tmdb-series', 'newest')
    expect(vodSort.getVodSortState('tmdb-series').mode).toBe('newest')
    expect(vodSort.getVodSortState('series').mode).toBe('title')
    expect(storage.get('iptv-desktop-vod-sort-tmdb-series')).toContain('newest')
  })
})

describe('sortStreams', () => {
  const s = (num: number, name: string, stream_id = num): Stream =>
    ({ num, name, stream_id }) as Stream
  const streams = [s(2, 'Bravo'), s(1, 'Charlie'), s(3, 'Alpha')]

  it('sorts by number, name and favorites in both directions', () => {
    expect(
      sortStreams(streams, { mode: 'number', direction: 'asc' }, new Set()).map((x) => x.num)
    ).toEqual([1, 2, 3])
    expect(
      sortStreams(streams, { mode: 'alphabetical', direction: 'desc' }, new Set()).map(
        (x) => x.name
      )
    ).toEqual(['Charlie', 'Bravo', 'Alpha'])
    expect(
      sortStreams(streams, { mode: 'favorites', direction: 'asc' }, new Set([3])).map((x) => x.num)
    ).toEqual([3, 1, 2])
  })
})

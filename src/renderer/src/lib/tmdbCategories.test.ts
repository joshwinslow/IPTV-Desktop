import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  movedToTop,
  parseTmdbCategoryId,
  presetCategories,
  tmdbCategoryId,
  withCategory,
  withoutCategory,
  type TmdbCategory
} from './tmdbCategories'
import type { TmdbSource } from '../../../shared/types'

const genres = [
  { id: 28, name: 'Action' },
  { id: 18, name: 'Drama' }
]

describe('category ids', () => {
  it('round-trip every source type', () => {
    const sources: TmdbSource[] = [
      { type: 'chart', chart: 'top_rated' },
      { type: 'genre', genreId: 18 },
      { type: 'collection', collectionId: 10 },
      { type: 'keyword', keywordId: 9663 },
      { type: 'company', companyId: 41077 },
      { type: 'network', networkId: 213 }
    ]
    for (const source of sources) {
      const id = tmdbCategoryId(source)
      expect(id.startsWith('tmdb:')).toBe(true)
      expect(parseTmdbCategoryId('movie', id)).toEqual({ kind: 'movie', source })
    }
  })

  it('reject malformed ids', () => {
    for (const id of [
      'genre:drama',
      'tmdb:',
      'tmdb:genre:',
      'tmdb:genre:0',
      'tmdb:genre:-3',
      'tmdb:genre:1.5',
      'tmdb:genre:12:extra',
      'tmdb:chart:latest',
      'tmdb:person:31'
    ]) {
      expect(parseTmdbCategoryId('series', id), id).toBeUndefined()
    }
  })
})

describe('list operations', () => {
  const presets = presetCategories(genres)

  it('presets are the three charts, then the genres', () => {
    expect(presets.map((c) => c.name)).toEqual([
      'Trending',
      'Popular',
      'Top Rated',
      'Action',
      'Drama'
    ])
    expect(presets[3].id).toBe('tmdb:genre:28')
  })

  it('adds at the top without duplicating', () => {
    const drama = presets[4]
    expect(withCategory(presets, drama).map((c) => c.id)).toEqual([
      drama.id,
      ...presets.slice(0, 4).map((c) => c.id)
    ])
  })

  it('removes and moves to top', () => {
    expect(withoutCategory(presets, 'tmdb:chart:popular')).toHaveLength(4)
    expect(movedToTop(presets, 'tmdb:genre:18')[0].name).toBe('Drama')
    expect(movedToTop(presets, 'tmdb:missing')).toEqual(presets)
  })
})

describe('store', () => {
  let storage: Map<string, string>
  beforeEach(() => {
    vi.resetModules()
    storage = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v)
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('seeds presets once, even after every category is removed', async () => {
    const store = await import('./tmdbCategories')
    store.seedTmdbCategories('movie', genres)
    expect(store.findTmdbCategory('movie', 'tmdb:genre:28')?.name).toBe('Action')
    for (const c of presetCategories(genres)) store.removeTmdbCategory('movie', c.id)
    store.seedTmdbCategories('movie', genres)
    expect(store.findTmdbCategory('movie', 'tmdb:genre:28')).toBeUndefined()
    // Kinds are separate lists.
    expect(store.findTmdbCategory('series', 'tmdb:genre:28')).toBeUndefined()
  })

  it('persists and drops corrupt entries on load', async () => {
    const good: TmdbCategory = {
      id: 'tmdb:keyword:9663',
      source: { type: 'keyword', keywordId: 9663 },
      name: 'Sequel'
    }
    storage.set(
      'iptv-desktop-tmdb-categories-series',
      JSON.stringify({
        seeded: true,
        categories: [
          good,
          { id: 'tmdb:genre:1', source: { type: 'genre', genreId: 2 }, name: 'x' },
          7
        ]
      })
    )
    const store = await import('./tmdbCategories')
    expect(store.findTmdbCategory('series', good.id)).toEqual(good)
    expect(store.findTmdbCategory('series', 'tmdb:genre:1')).toBeUndefined()
    store.moveTmdbCategoryToTop('series', good.id)
    expect(JSON.parse(storage.get('iptv-desktop-tmdb-categories-series')!).categories).toEqual([
      good
    ])
  })
})

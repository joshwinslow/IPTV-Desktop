import { describe, expect, it } from 'vitest'
import {
  categoryKey,
  mergePages,
  pagesToFetch,
  parseCollection,
  parsePage,
  parseSearch,
  planCategory,
  validateCategoryDef,
  validateSearch
} from './tmdbPlan'

describe('validateCategoryDef', () => {
  it('accepts valid definitions and strips extra fields', () => {
    expect(
      validateCategoryDef({ kind: 'series', source: { type: 'network', networkId: 213, x: 1 } })
    ).toEqual({ kind: 'series', source: { type: 'network', networkId: 213 } })
  })

  it("rejects combinations TMDB doesn't offer", () => {
    const bad = [
      { kind: 'series', source: { type: 'collection', collectionId: 1 } },
      { kind: 'movie', source: { type: 'network', networkId: 1 } },
      { kind: 'series', source: { type: 'chart', chart: 'now_playing' } },
      { kind: 'movie', source: { type: 'chart', chart: 'on_the_air' } },
      { kind: 'movie', source: { type: 'genre', genreId: -1 } },
      { kind: 'movie', source: { type: 'keyword', keywordId: '5' } },
      { kind: 'other', source: { type: 'genre', genreId: 1 } },
      null
    ]
    for (const def of bad) expect(() => validateCategoryDef(def)).toThrow()
  })
})

describe('planCategory', () => {
  it('maps charts to their endpoints', () => {
    expect(planCategory({ kind: 'series', source: { type: 'chart', chart: 'trending' } })).toEqual({
      shape: 'paged',
      path: '/trending/tv/week',
      params: {},
      maxPages: 25
    })
  })

  it('maps filters to discover on the right media type', () => {
    expect(planCategory({ kind: 'movie', source: { type: 'keyword', keywordId: 9663 } })).toEqual({
      shape: 'paged',
      path: '/discover/movie',
      params: {
        with_keywords: '9663',
        sort_by: 'popularity.desc',
        include_adult: 'false',
        include_video: 'false'
      },
      maxPages: 25
    })
    const network = planCategory({ kind: 'series', source: { type: 'network', networkId: 49 } })
    expect(network.path).toBe('/discover/tv')
    expect(network.params).toMatchObject({ with_networks: '49' })
  })

  it('fetches a collection in one request', () => {
    expect(
      planCategory({ kind: 'movie', source: { type: 'collection', collectionId: 1241 } })
    ).toEqual({ shape: 'collection', path: '/collection/1241', params: {} })
  })

  it('keys categories stably per kind', () => {
    expect(categoryKey({ kind: 'movie', source: { type: 'genre', genreId: 18 } })).toBe(
      'movie:genre:18'
    )
    expect(categoryKey({ kind: 'series', source: { type: 'genre', genreId: 18 } })).toBe(
      'series:genre:18'
    )
  })
})

describe('parsing', () => {
  it('reads a page, skipping malformed entries', () => {
    expect(
      parsePage({
        total_pages: 7,
        results: [{ id: 1, vote_average: 7.5, vote_count: 900 }, { id: 'x' }, { id: 2 }]
      })
    ).toEqual({
      totalPages: 7,
      results: [
        { id: 1, voteAverage: 7.5, voteCount: 900 },
        { id: 2, voteAverage: 0, voteCount: 0 }
      ]
    })
    expect(parsePage(null)).toEqual({ results: [], totalPages: 1 })
  })

  it('orders a collection by release date, undated last', () => {
    const parts = [
      { id: 3, release_date: '' },
      { id: 2, release_date: '2004-06-04' },
      { id: 1, release_date: '2001-11-16' }
    ]
    expect(parseCollection({ parts }).map((r) => r.id)).toEqual([1, 2, 3])
  })

  it('merges pages keeping first positions', () => {
    const r = (id: number): { id: number; voteAverage: number; voteCount: number } => ({
      id,
      voteAverage: 0,
      voteCount: 0
    })
    expect(
      mergePages([
        [r(1), r(2)],
        [r(2), r(3)]
      ]).map((x) => x.id)
    ).toEqual([1, 2, 3])
  })

  it('caps pages at the plan and at TMDB’s 500', () => {
    expect(pagesToFetch(3, 50)).toBe(3)
    expect(pagesToFetch(9000, 25)).toBe(25)
    expect(pagesToFetch(9000, 9000)).toBe(500)
    expect(pagesToFetch(0, 50)).toBe(1)
  })

  it('parses search results with company countries', () => {
    expect(
      parseSearch(
        {
          results: [
            { id: 41077, name: 'A24', origin_country: 'US' },
            { id: 2, name: '' }
          ]
        },
        'company'
      )
    ).toEqual([{ id: 41077, name: 'A24', detail: 'US' }])
  })

  it('validates searches', () => {
    expect(validateSearch('keyword', '  heist ')).toEqual({ type: 'keyword', query: 'heist' })
    expect(() => validateSearch('person', 'x')).toThrow()
    expect(() => validateSearch('keyword', '   ')).toThrow()
  })
})

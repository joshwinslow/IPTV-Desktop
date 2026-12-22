import { describe, expect, it } from 'vitest'
import {
  matchTmdbCached,
  matchTmdbResults,
  representative,
  tmdbIdOf,
  tmdbIndex,
  versionLabels
} from './tmdbMatch'

type Title = { name: string; tmdb_id?: string | number; tmdb?: string | number }

describe('tmdbIdOf', () => {
  it('reads either field, as string or number', () => {
    expect(tmdbIdOf({ tmdb_id: '603' })).toBe(603)
    expect(tmdbIdOf({ tmdb_id: 603 })).toBe(603)
    expect(tmdbIdOf({ tmdb_id: '', tmdb: ' 11 ' })).toBe(11)
  })

  it('treats empty, zero and junk as absent', () => {
    for (const tmdb_id of ['', '0', 0, 'n/a', '12a', -4, 1.5]) {
      expect(tmdbIdOf({ tmdb_id }), String(tmdb_id)).toBeUndefined()
    }
    expect(tmdbIdOf({})).toBeUndefined()
  })
})

describe('matching', () => {
  const alt: Title = { name: 'ALT: The Matrix', tmdb_id: '603' }
  const hd: Title = { name: 'The Matrix', tmdb_id: '603' }
  const uhd: Title = { name: 'The Matrix 4K', tmdb_id: 603 }
  const heat: Title = { name: 'Heat', tmdb_id: '949' }
  const unknown: Title = { name: 'No id' }
  const library = [heat, alt, hd, unknown, uhd]

  it('prefers the first entry that is not an alternate cut', () => {
    expect(representative([alt, hd, uhd])).toBe(hd)
    expect(representative([alt])).toBe(alt)
    expect(representative([{ name: 'Alternate Realities' }, hd]).name).toBe('Alternate Realities')
  })

  it('keeps TMDB order, one entry per title, and drops what the library lacks', () => {
    const index = tmdbIndex(library)
    const { titles } = matchTmdbResults(
      [
        { id: 603, voteAverage: 8.2, voteCount: 25000 },
        { id: 1, voteAverage: 9, voteCount: 10 },
        { id: 949, voteAverage: 7.9, voteCount: 7000 },
        { id: 603, voteAverage: 8.2, voteCount: 25000 }
      ],
      index
    )
    expect(titles).toEqual([hd, heat])
  })

  it('rates with the weighted rating, leaving unrated titles out', () => {
    const { ratings } = matchTmdbResults(
      [
        { id: 603, voteAverage: 8, voteCount: 1000 },
        { id: 949, voteAverage: 0, voteCount: 0 }
      ],
      tmdbIndex(library)
    )
    expect(ratings.get(hd)).toBeCloseTo(8, 5)
    expect(ratings.has(alt)).toBe(false)
    expect(ratings.has(heat)).toBe(false)
  })

  it('memoizes the index per library and the match per results array', () => {
    expect(tmdbIndex(library)).toBe(tmdbIndex(library))
    const results = [{ id: 949, voteAverage: 7, voteCount: 70 }]
    const index = tmdbIndex(library)
    expect(matchTmdbCached(results, index)).toBe(matchTmdbCached(results, index))
  })
})

describe('versionLabels', () => {
  it('names sub and dub versions', () => {
    expect(versionLabels([{ name: 'Frieren (Sub)' }, { name: 'Frieren [DUB]' }])).toEqual([
      'Sub',
      'Dub'
    ])
  })

  it('calls the one unmarked version the original', () => {
    expect(versionLabels([{ name: 'The Matrix' }, { name: 'ALT: The Matrix' }])).toEqual([
      'Original',
      'Alt cut'
    ])
  })

  it('falls back to names when labels would repeat or say nothing', () => {
    expect(versionLabels([{ name: 'Show HD' }, { name: 'Show 4K' }])).toEqual([
      'Show HD',
      'Show 4K'
    ])
    expect(versionLabels([{ name: 'A (Dub)' }, { name: 'B (Dub)' }])).toEqual([
      'A (Dub)',
      'B (Dub)'
    ])
    expect(versionLabels([{ name: 'Subway Stories' }, { name: 'X' }])).toEqual([
      'Subway Stories',
      'X'
    ])
  })
})

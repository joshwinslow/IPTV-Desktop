import { describe, expect, it } from 'vitest'
import {
  buildVodCatalog,
  genreCategoryId,
  genresForName,
  isGenreCategoryId,
  parseGenreList,
  resolveGenres
} from './vodGenres'

describe('parseGenreList', () => {
  it('splits on commas only, keeping & names intact', () => {
    expect(parseGenreList('series', 'Sci-Fi & Fantasy, Drama,War & Politics')).toEqual([
      'Sci-Fi & Fantasy',
      'Drama',
      'War & Politics'
    ])
  })

  it('drops unknown entries, empties and duplicates', () => {
    expect(parseGenreList('series', 'Drama, , Telenovela, drama')).toEqual(['Drama'])
    expect(parseGenreList('series', '')).toEqual([])
    expect(parseGenreList('series', undefined)).toEqual([])
  })

  it("maps through the kind's own list", () => {
    expect(parseGenreList('movie', 'Sci-Fi & Fantasy')).toEqual(['Science Fiction', 'Fantasy'])
    expect(parseGenreList('series', 'Science Fiction')).toEqual(['Sci-Fi & Fantasy'])
  })
})

describe('genresForName', () => {
  it('matches whole names, ignoring case, punctuation and & vs and', () => {
    expect(genresForName('series', 'sci fi and fantasy')).toEqual(['Sci-Fi & Fantasy'])
    expect(genresForName('movie', 'DOCUMENTARIES')).toEqual(['Documentary'])
    expect(genresForName('movie', 'TV Movie')).toEqual(['TV Movie'])
  })

  it('leaves curated and prefixed categories alone', () => {
    for (const name of ['Cartoons', 'Korean Drama', 'Anime Sub', '4K | Action', 'Netflix']) {
      expect(genresForName('movie', name)).toEqual([])
      expect(genresForName('series', name)).toEqual([])
    }
  })
})

describe('resolveGenres', () => {
  it('unions the panel genre field with the operator category genres', () => {
    expect(resolveGenres('series', 'Drama, Crime', ['Comedy', 'Drama'])).toEqual([
      'Drama',
      'Crime',
      'Comedy'
    ])
    expect(resolveGenres('movie', undefined, ['Action'])).toEqual(['Action'])
    expect(resolveGenres('movie', undefined, [])).toEqual([])
  })
})

describe('genre category ids', () => {
  it('are URL-safe and namespaced apart from panel ids', () => {
    expect(genreCategoryId('Sci-Fi & Fantasy')).toBe('genre:sci-fi-and-fantasy')
    expect(isGenreCategoryId(genreCategoryId('Drama'))).toBe(true)
    expect(isGenreCategoryId('12')).toBe(false)
  })
})

describe('buildVodCatalog', () => {
  const categories = [
    { category_id: '1', category_name: 'Netflix' },
    { category_id: '2', category_name: 'Comedy' },
    { category_id: '3', category_name: 'Sci-Fi' },
    { category_id: '4', category_name: 'Cartoons' }
  ]
  const titles = [
    { name: 'a', category_id: '1', genre: 'Drama, Comedy' },
    { name: 'b', category_id: '2', genre: 'Drama' },
    { name: 'c', category_id: '3' },
    { name: 'd', category_id: '4', genre: 'Animation, Romance' },
    { name: 'e', category_id: '1' }
  ]

  it('replaces genre-named categories, keeps the rest, and places genres in panel order', () => {
    const catalog = buildVodCatalog('series', titles, categories)
    expect(catalog.categories.map((c) => c.category_name)).toEqual([
      'Netflix',
      'Comedy',
      'Sci-Fi & Fantasy',
      // Genres only the genre field names, after the last placed genre.
      'Animation',
      'Drama',
      'Romance',
      'Cartoons'
    ])
  })

  it('puts a title under every genre it resolves to', () => {
    const { groups } = buildVodCatalog('series', titles, categories)
    const names = (id: string): string[] => (groups.get(id) ?? []).map((t) => t.name)
    expect(names(genreCategoryId('Drama'))).toEqual(['a', 'b'])
    expect(names(genreCategoryId('Comedy'))).toEqual(['a', 'b'])
    expect(names(genreCategoryId('Sci-Fi & Fantasy'))).toEqual(['c'])
    // Non-genre operator categories keep all their titles.
    expect(names('1')).toEqual(['a', 'e'])
  })

  it('keeps replaced operator categories resolvable by id', () => {
    const { groups, names } = buildVodCatalog('series', titles, categories)
    expect(groups.get('2')?.map((t) => t.name)).toEqual(['b'])
    expect(names.get('2')).toBe('Comedy')
    expect(names.get(genreCategoryId('Romance'))).toBe('Romance')
  })

  it('memoizes per response and category content', () => {
    const first = buildVodCatalog('series', titles, categories)
    expect(
      buildVodCatalog(
        'series',
        titles,
        categories.map((c) => ({ ...c }))
      )
    ).toBe(first)
    expect(
      buildVodCatalog('series', titles, [...categories, { category_id: '9', category_name: 'X' }])
    ).not.toBe(first)
  })

  it('leaves the panel list as-is when nothing is a genre', () => {
    const plain = [{ category_id: '1', category_name: 'Netflix' }]
    const catalog = buildVodCatalog('movie', [{ name: 'a', category_id: '1' }], plain)
    expect(catalog.categories).toEqual(plain)
  })
})

import type { Category } from '@renderer/api/xtream-service'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'
import { groupByCategory, titleCategoryIds, type Groupable } from '@renderer/api/vodNormalize'

// Genre categories built from the library itself, without a TMDB key
// (docs/plans/genres-and-ratings.md, "Fallback mode"). Pure: no `window`, no
// Electron, so it's unit-tested directly.
//
// A title's genres are the union of two key-free sources:
//   1. the panel's own `genre` field (series carry it ~95% of the time, as
//      TMDB TV genre names; movie lists don't carry it at all on the panels
//      measured, but are read the same way in case one does)
//   2. its operator category, when that category's name is a genre
// Operator categories whose name is a genre are replaced by the genre category
// in the browse list; every other operator category stays as it is.

/** TMDB's genre names, which the panel's series `genre` field already uses.
    The two kinds' lists differ ("Science Fiction" vs "Sci-Fi & Fantasy") and
    are never merged. */
const CANONICAL: Record<VodKind, string[]> = {
  movie: [
    'Action',
    'Adventure',
    'Animation',
    'Comedy',
    'Crime',
    'Documentary',
    'Drama',
    'Family',
    'Fantasy',
    'History',
    'Horror',
    'Music',
    'Mystery',
    'Romance',
    'Science Fiction',
    'TV Movie',
    'Thriller',
    'War',
    'Western'
  ],
  // TMDB's TV list, plus Romance and History: not TV genres on TMDB, but the
  // panel's series genre field carries them (63 and 12 shows measured).
  series: [
    'Action & Adventure',
    'Animation',
    'Comedy',
    'Crime',
    'Documentary',
    'Drama',
    'Family',
    'History',
    'Kids',
    'Mystery',
    'News',
    'Reality',
    'Romance',
    'Sci-Fi & Fantasy',
    'Soap',
    'Talk',
    'War & Politics',
    'Western'
  ]
}

/**
 * Other spellings of a genre, matched whole-name only (after `normalize`).
 * Deliberately strict: a miss only leaves an operator category as its own row,
 * while a loose match would fold a curated category ("Cartoons", "Korean
 * Drama", "4K Action") into a genre and make it disappear. So no prefix
 * stripping and no near-genres like Cartoons → Animation or Anime.
 */
const ALIASES: Record<VodKind, Record<string, string[]>> = {
  movie: {
    'action and adventure': ['Action', 'Adventure'],
    'sci fi': ['Science Fiction'],
    scifi: ['Science Fiction'],
    'sci fi and fantasy': ['Science Fiction', 'Fantasy'],
    documentaries: ['Documentary'],
    comedies: ['Comedy'],
    dramas: ['Drama'],
    thrillers: ['Thriller'],
    westerns: ['Western'],
    'tv movies': ['TV Movie'],
    'war and politics': ['War']
  },
  series: {
    action: ['Action & Adventure'],
    adventure: ['Action & Adventure'],
    'sci fi': ['Sci-Fi & Fantasy'],
    scifi: ['Sci-Fi & Fantasy'],
    'science fiction': ['Sci-Fi & Fantasy'],
    fantasy: ['Sci-Fi & Fantasy'],
    documentaries: ['Documentary'],
    comedies: ['Comedy'],
    dramas: ['Drama'],
    westerns: ['Western'],
    war: ['War & Politics'],
    politics: ['War & Politics'],
    'reality tv': ['Reality'],
    'talk show': ['Talk'],
    'talk shows': ['Talk'],
    'soap opera': ['Soap'],
    'soap operas': ['Soap']
  }
}

/** "Sci-Fi & Fantasy" → "sci fi and fantasy": case, punctuation and `&` vs
    "and" don't decide a match. */
function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const lookupCache = new Map<VodKind, ReadonlyMap<string, string[]>>()

function lookup(kind: VodKind): ReadonlyMap<string, string[]> {
  let table = lookupCache.get(kind)
  if (!table) {
    const entries = new Map<string, string[]>()
    for (const name of CANONICAL[kind]) entries.set(normalize(name), [name])
    for (const [alias, names] of Object.entries(ALIASES[kind])) entries.set(alias, names)
    lookupCache.set(kind, (table = entries))
  }
  return table
}

/** The genres a name stands for: an operator category name or one entry of a
    panel genre list. Empty when it isn't a genre. */
export function genresForName(kind: VodKind, name: string): string[] {
  return lookup(kind).get(normalize(name)) ?? []
}

/**
 * The panel's genre field: comma-separated TMDB names. Split on commas only,
 * because the names themselves contain `&` ("Sci-Fi & Fantasy", "War &
 * Politics"). Entries that aren't a known genre are dropped rather than
 * becoming categories of their own: one panel's typo or language would
 * otherwise add a row.
 */
export function parseGenreList(kind: VodKind, value: unknown): string[] {
  if (typeof value !== 'string' || !value.trim()) return []
  const genres = new Set<string>()
  for (const part of value.split(',')) {
    for (const genre of genresForName(kind, part)) genres.add(genre)
  }
  return [...genres]
}

/** A title's genres: its panel genre list, then whatever its operator
    categories stand for, deduplicated. */
export function resolveGenres(
  kind: VodKind,
  panelGenre: unknown,
  categoryGenres: readonly string[]
): string[] {
  return [...new Set([...parseGenreList(kind, panelGenre), ...categoryGenres])]
}

// Genre categories live in their own id namespace, so they never collide with
// the panel's numeric category ids in routes or in the vodCategoryPrefs
// stores. A slug rather than the raw name keeps `&` and spaces out of URLs.
const GENRE_PREFIX = 'genre:'

export function genreCategoryId(name: string): string {
  return GENRE_PREFIX + normalize(name).replace(/ /g, '-')
}

export function isGenreCategoryId(id: string): boolean {
  return id.startsWith(GENRE_PREFIX)
}

export type VodCatalog<T> = {
  /** The browse page's categories, in order: genre categories plus the
      operator categories that aren't genres. */
  categories: Category[]
  /** Every id a route can open → its titles: genre ids, and every operator
      category id, including the ones replaced by a genre. Those stay
      resolvable so Continue Watching entries and links recorded before (or
      pointing at them) still open. */
  groups: ReadonlyMap<string, T[]>
  /** Every id in `groups` → its display name. */
  names: ReadonlyMap<string, string>
  /** The whole library, in panel order: TMDB categories match against it. */
  titles: T[]
}

type CatalogTitle = Groupable & { genre?: string }

// Memoized per response array, like groupByCategory: the library cache hands
// back the same array until it refetches. The category list is cached on a
// shorter TTL, so it's compared by content rather than identity; otherwise
// each category refetch would regroup the library and re-sample every row.
const catalogCache = new WeakMap<object, { signature: string; catalog: VodCatalog<unknown> }>()

export function buildVodCatalog<T extends CatalogTitle>(
  kind: VodKind,
  titles: T[],
  categories: Category[]
): VodCatalog<T> {
  const signature =
    kind +
    '\u0000' +
    categories.map((c) => `${c.category_id}\u0001${c.category_name}`).join('\u0002')
  const cached = catalogCache.get(titles)
  if (cached && cached.signature === signature) return cached.catalog as VodCatalog<T>

  const categoryGenres = new Map<string, string[]>()
  for (const category of categories) {
    const genres = genresForName(kind, category.category_name)
    if (genres.length) categoryGenres.set(category.category_id, genres)
  }

  // Panel order within each genre, the same as within an operator category.
  const genreGroups = new Map<string, T[]>()
  for (const title of titles) {
    const fromCategories = titleCategoryIds(title).flatMap((id) => categoryGenres.get(id) ?? [])
    for (const genre of resolveGenres(kind, title.genre, fromCategories)) {
      let group = genreGroups.get(genre)
      if (!group) genreGroups.set(genre, (group = []))
      group.push(title)
    }
  }

  const groups = new Map<string, T[]>(groupByCategory(titles))
  const names = new Map<string, string>(categories.map((c) => [c.category_id, c.category_name]))
  const genreCategory = (genre: string): Category => {
    const id = genreCategoryId(genre)
    groups.set(id, genreGroups.get(genre)!)
    names.set(id, genre)
    return { category_id: id, category_name: genre }
  }

  // Keep the operator's ordering: a genre takes the place of the first
  // operator category that stands for it. Genres no operator category names
  // (series' Romance, from the genre field alone) go right after the last
  // placed genre, alphabetically, keeping the genres together.
  const ordered: Category[] = []
  const placed = new Set<string>()
  let afterLastGenre = -1
  for (const category of categories) {
    const genres = categoryGenres.get(category.category_id)
    if (!genres) {
      ordered.push(category)
      continue
    }
    for (const genre of genres) {
      if (placed.has(genre) || !genreGroups.has(genre)) continue
      placed.add(genre)
      ordered.push(genreCategory(genre))
      afterLastGenre = ordered.length
    }
  }
  const unplaced = [...genreGroups.keys()]
    .filter((genre) => !placed.has(genre))
    .sort((a, b) => a.localeCompare(b))
    .map(genreCategory)
  ordered.splice(afterLastGenre === -1 ? ordered.length : afterLastGenre, 0, ...unplaced)

  const catalog: VodCatalog<T> = { categories: ordered, groups, names, titles }
  catalogCache.set(titles, { signature, catalog })
  return catalog
}

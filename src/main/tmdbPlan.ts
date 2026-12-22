import type {
  TmdbCategoryDef,
  TmdbKind,
  TmdbResult,
  TmdbSearchResult,
  TmdbSearchType,
  TmdbSource
} from '../shared/types'

// Pure request planning and response parsing for TMDB categories
// (docs/plans/genres-and-ratings.md, Part 1). No electron, no fetch: tested
// directly.

/** Pages fetched per source type. A big discover category ("Drama") means
    "the most popular N", not every title: the provider tab covers the rest. */
export const CHART_PAGES = 25
export const DISCOVER_PAGES = 25
/** TMDB refuses pages past 500 on every paged endpoint. */
export const TMDB_MAX_PAGE = 500

export type CategoryPlan =
  | { shape: 'paged'; path: string; params: Record<string, string>; maxPages: number }
  | { shape: 'collection'; path: string; params: Record<string, string> }

/** TMDB's path segment for a kind: series are `tv`. */
export function tmdbMediaType(kind: TmdbKind): 'movie' | 'tv' {
  return kind === 'movie' ? 'movie' : 'tv'
}

const CHART_PATHS: Record<TmdbKind, Partial<Record<string, string>>> = {
  movie: {
    trending: '/trending/movie/week',
    popular: '/movie/popular',
    top_rated: '/movie/top_rated',
    now_playing: '/movie/now_playing'
  },
  series: {
    trending: '/trending/tv/week',
    popular: '/tv/popular',
    top_rated: '/tv/top_rated',
    on_the_air: '/tv/on_the_air'
  }
}

const DISCOVER_FILTERS: Partial<Record<TmdbSource['type'], string>> = {
  genre: 'with_genres',
  keyword: 'with_keywords',
  company: 'with_companies',
  network: 'with_networks'
}

function positiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

/**
 * Validates a definition arriving over IPC and returns a clean copy, or
 * throws. Rejects combinations TMDB doesn't offer (a series collection, a
 * movie network) rather than letting them fail as an empty category.
 */
export function validateCategoryDef(input: unknown): TmdbCategoryDef {
  const def = input as { kind?: unknown; source?: Record<string, unknown> } | null
  const kind = def?.kind
  if (kind !== 'movie' && kind !== 'series') throw new Error('Invalid TMDB category kind')
  const source = def?.source
  if (!source || typeof source !== 'object') throw new Error('Invalid TMDB category source')

  switch (source.type) {
    case 'chart': {
      if (typeof source.chart !== 'string' || !CHART_PATHS[kind][source.chart]) {
        throw new Error('Invalid TMDB chart')
      }
      return { kind, source: { type: 'chart', chart: source.chart as never } }
    }
    case 'genre':
      if (!positiveInt(source.genreId)) break
      return { kind, source: { type: 'genre', genreId: source.genreId } }
    case 'collection':
      if (kind !== 'movie' || !positiveInt(source.collectionId)) break
      return { kind, source: { type: 'collection', collectionId: source.collectionId } }
    case 'keyword':
      if (!positiveInt(source.keywordId)) break
      return { kind, source: { type: 'keyword', keywordId: source.keywordId } }
    case 'company':
      if (!positiveInt(source.companyId)) break
      return { kind, source: { type: 'company', companyId: source.companyId } }
    case 'network':
      if (kind !== 'series' || !positiveInt(source.networkId)) break
      return { kind, source: { type: 'network', networkId: source.networkId } }
  }
  throw new Error('Invalid TMDB category source')
}

/** Stable cache key, and the basis of the category's route id. */
export function categoryKey({ kind, source }: TmdbCategoryDef): string {
  switch (source.type) {
    case 'chart':
      return `${kind}:chart:${source.chart}`
    case 'genre':
      return `${kind}:genre:${source.genreId}`
    case 'collection':
      return `${kind}:collection:${source.collectionId}`
    case 'keyword':
      return `${kind}:keyword:${source.keywordId}`
    case 'company':
      return `${kind}:company:${source.companyId}`
    case 'network':
      return `${kind}:network:${source.networkId}`
  }
}

/** The request(s) that fill a category. Expects a validated definition. */
export function planCategory({ kind, source }: TmdbCategoryDef): CategoryPlan {
  if (source.type === 'chart') {
    return {
      shape: 'paged',
      path: CHART_PATHS[kind][source.chart]!,
      params: {},
      maxPages: CHART_PAGES
    }
  }
  if (source.type === 'collection') {
    return { shape: 'collection', path: `/collection/${source.collectionId}`, params: {} }
  }
  const id =
    source.type === 'genre'
      ? source.genreId
      : source.type === 'keyword'
        ? source.keywordId
        : source.type === 'company'
          ? source.companyId
          : source.networkId
  return {
    shape: 'paged',
    path: `/discover/${tmdbMediaType(kind)}`,
    params: {
      [DISCOVER_FILTERS[source.type]!]: String(id),
      sort_by: 'popularity.desc',
      include_adult: 'false',
      ...(kind === 'movie' ? { include_video: 'false' } : {})
    },
    maxPages: DISCOVER_PAGES
  }
}

function toResult(entry: unknown): TmdbResult | null {
  const raw = entry as { id?: unknown; vote_average?: unknown; vote_count?: unknown } | null
  if (!raw || !positiveInt(raw.id)) return null
  return {
    id: raw.id,
    voteAverage: typeof raw.vote_average === 'number' ? raw.vote_average : 0,
    voteCount: typeof raw.vote_count === 'number' ? raw.vote_count : 0
  }
}

/** One paged response: its results plus how many pages TMDB says exist. */
export function parsePage(json: unknown): { results: TmdbResult[]; totalPages: number } {
  const raw = json as { results?: unknown; total_pages?: unknown } | null
  const results = Array.isArray(raw?.results)
    ? raw.results.map(toResult).filter((r): r is TmdbResult => r !== null)
    : []
  const totalPages = positiveInt(raw?.total_pages) ? raw.total_pages : 1
  return { results, totalPages }
}

/** A collection's films, oldest first: the franchise's watch order. */
export function parseCollection(json: unknown): TmdbResult[] {
  const parts = (json as { parts?: unknown } | null)?.parts
  if (!Array.isArray(parts)) return []
  return parts
    .map((part) => ({ result: toResult(part), date: String(part?.release_date ?? '') }))
    .filter((p): p is { result: TmdbResult; date: string } => p.result !== null)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
    .map((p) => p.result)
}

/** Pages are fetched in parallel and popularity shifts between requests, so a
    title can land on two pages: keep its first (highest) position. */
export function mergePages(pages: TmdbResult[][]): TmdbResult[] {
  const seen = new Set<number>()
  const merged: TmdbResult[] = []
  for (const page of pages) {
    for (const result of page) {
      if (seen.has(result.id)) continue
      seen.add(result.id)
      merged.push(result)
    }
  }
  return merged
}

export function pagesToFetch(totalPages: number, maxPages: number): number {
  return Math.max(1, Math.min(totalPages, maxPages, TMDB_MAX_PAGE))
}

const SEARCH_TYPES: TmdbSearchType[] = ['collection', 'keyword', 'company']
const MAX_QUERY_LENGTH = 200

export function validateSearch(
  type: unknown,
  query: unknown
): { type: TmdbSearchType; query: string } {
  if (!SEARCH_TYPES.includes(type as TmdbSearchType)) throw new Error('Invalid TMDB search type')
  if (typeof query !== 'string') throw new Error('Invalid TMDB search query')
  const trimmed = query.trim()
  if (!trimmed || trimmed.length > MAX_QUERY_LENGTH) throw new Error('Invalid TMDB search query')
  return { type: type as TmdbSearchType, query: trimmed }
}

export function parseSearch(json: unknown, type: TmdbSearchType): TmdbSearchResult[] {
  const results = (json as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []
  const parsed: TmdbSearchResult[] = []
  for (const entry of results) {
    if (!entry || !positiveInt(entry.id) || typeof entry.name !== 'string' || !entry.name) continue
    const detail =
      type === 'company' && typeof entry.origin_country === 'string' && entry.origin_country
        ? entry.origin_country
        : undefined
    parsed.push({ id: entry.id, name: entry.name, ...(detail ? { detail } : {}) })
  }
  return parsed
}

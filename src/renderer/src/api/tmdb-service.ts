import { queryOptions, type UseQueryOptions } from '@tanstack/react-query'
import type {
  TmdbCategoryDef,
  TmdbGenre,
  TmdbKind,
  TmdbResult,
  TmdbSearchResult,
  TmdbSearchType
} from '../../../shared/types'
import { refreshTmdbStatus } from '@renderer/lib/tmdb'
import { queryClient } from '@renderer/lib/queryClient'

// Renderer side of the TMDB categories: every request runs in main, which
// holds the key and keeps results on disk (stale-while-revalidate). These
// queries only spare repeat IPC calls within a session, so a long staleTime is
// fine: main already refreshes day-old results in the background.
//
// Not under ['source', …]: TMDB results don't depend on the provider. Only
// matching them against the library does, and that happens at render.

const STALE_MS = 60 * 60 * 1000

async function withStatusRefresh<T>(request: Promise<T>): Promise<T> {
  try {
    return await request
  } catch (err) {
    // A 401 marked the key invalid in main; pick that up so the tab goes.
    void refreshTmdbStatus()
    throw err
  }
}

type CategoryKey = ['tmdb', 'category', TmdbCategoryDef]
type GenresKey = ['tmdb', 'genres', TmdbKind]
type Options<T, K extends unknown[]> = UseQueryOptions<T, Error, T, K> & { queryKey: K }

export function tmdbCategoryQuery(def: TmdbCategoryDef): Options<TmdbResult[], CategoryKey> {
  return queryOptions({
    queryKey: ['tmdb', 'category', def] as CategoryKey,
    queryFn: (): Promise<TmdbResult[]> => withStatusRefresh(window.api.getTmdbCategory(def)),
    staleTime: STALE_MS,
    // Main already retries rate limits; a failure here is real.
    retry: false
  })
}

export function tmdbGenresQuery(kind: TmdbKind): Options<TmdbGenre[], GenresKey> {
  return queryOptions({
    queryKey: ['tmdb', 'genres', kind] as GenresKey,
    queryFn: (): Promise<TmdbGenre[]> => withStatusRefresh(window.api.getTmdbGenres(kind)),
    staleTime: STALE_MS,
    retry: false
  })
}

/** For route loaders: a category's results through the same query cache. */
export function fetchTmdbCategory(def: TmdbCategoryDef): Promise<TmdbResult[]> {
  return queryClient.ensureQueryData(tmdbCategoryQuery(def))
}

type SearchKey = ['tmdb', 'search', TmdbSearchType, string]

export function tmdbSearchQuery(
  type: TmdbSearchType,
  query: string
): Options<TmdbSearchResult[], SearchKey> {
  return queryOptions({
    queryKey: ['tmdb', 'search', type, query] as SearchKey,
    queryFn: (): Promise<TmdbSearchResult[]> =>
      withStatusRefresh(window.api.searchTmdb(type, query)),
    staleTime: STALE_MS,
    retry: false
  })
}

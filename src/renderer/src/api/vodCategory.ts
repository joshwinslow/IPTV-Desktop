import { fetchTmdbCategory } from '@renderer/api/tmdb-service'
import { matchTmdbCached, tmdbIndex, type TmdbIdentified } from '@renderer/api/tmdbMatch'
import type { VodCatalog } from '@renderer/api/vodGenres'
import {
  CHART_NAMES,
  findTmdbCategory,
  isTmdbCategoryId,
  parseTmdbCategoryId
} from '@renderer/lib/tmdbCategories'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'

export type VodCategory<T> = {
  titles: T[]
  name: string
  /** TMDB categories only: each title's weighted rating, replacing the
      panel's for the grid's Rating sort. */
  ratings?: ReadonlyMap<T, number>
  /** A TMDB category that couldn't be loaded (no key, TMDB unreachable with
      nothing cached). */
  unavailable?: boolean
}

/**
 * What `/movies/$categoryId` and `/series/$categoryId` show: a panel category,
 * a genre category (`genre:drama`) or a TMDB category (`tmdb:genre:18`). A
 * TMDB id is fetched from the id alone, so a category removed from the TMDB
 * tab still opens from an old link or Continue Watching entry.
 */
export async function resolveVodCategory<T extends TmdbIdentified>(
  kind: VodKind,
  id: string,
  catalog: VodCatalog<T>
): Promise<VodCategory<T>> {
  if (!isTmdbCategoryId(id)) {
    return { titles: catalog.groups.get(id) ?? [], name: catalog.names.get(id) ?? id }
  }
  const def = parseTmdbCategoryId(kind, id)
  const name =
    findTmdbCategory(kind, id)?.name ??
    (def?.source.type === 'chart' ? CHART_NAMES[def.source.chart] : 'TMDB')
  if (!def) return { titles: [], name, unavailable: true }
  try {
    const results = await fetchTmdbCategory(def)
    const { titles, ratings } = matchTmdbCached(results, tmdbIndex(catalog.titles))
    return { titles, name, ratings }
  } catch {
    return { titles: [], name, unavailable: true }
  }
}

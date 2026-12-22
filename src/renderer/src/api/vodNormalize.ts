import type { Episode, Season, SeriesInfo, SeriesSummary } from '@renderer/api/vod-service'

// Pure response normalization for vod-service.ts, kept free of `window.api`
// (which vod-service reaches through sources.ts at import) so it can be unit
// tested.

export const DEFAULT_CONTAINER = 'mp4'

type RawSeriesInfo = {
  info?: SeriesSummary
  seasons?: unknown
  episodes?: unknown
}

/**
 * `get_series_info` is the least consistent response the panel serves:
 * `episodes` arrives as an object keyed by season number on most panels but as
 * a bare array on some, `seasons` is occasionally missing entirely, and
 * `episode_num`/`season` come through as strings about half the time. Normalize
 * all of it here so nothing downstream has to branch.
 */
export function normalizeSeriesInfo(raw: unknown): SeriesInfo {
  if (!raw || typeof raw !== 'object') return { info: null, seasons: [], episodes: {} }
  const { info, seasons, episodes } = raw as RawSeriesInfo

  const episodeGroups: unknown[] = Array.isArray(episodes)
    ? episodes
    : episodes && typeof episodes === 'object'
      ? Object.values(episodes)
      : []

  const normalized: Record<string, Episode[]> = {}
  for (const group of episodeGroups) {
    if (!Array.isArray(group)) continue
    for (const entry of group) {
      const episode = normalizeEpisode(entry)
      if (!episode) continue
      ;(normalized[String(episode.season)] ??= []).push(episode)
    }
  }
  for (const list of Object.values(normalized)) {
    list.sort((a, b) => a.episode_num - b.episode_num)
  }

  // Trust the episodes we actually parsed over the `seasons` array: panels
  // sometimes advertise seasons that carry no playable episodes, which would
  // render as empty tabs.
  const seasonMeta = new Map<number, Season>()
  if (Array.isArray(seasons)) {
    for (const entry of seasons as Season[]) {
      const number = toNumber(entry?.season_number)
      if (number !== undefined) seasonMeta.set(number, { ...entry, season_number: number })
    }
  }

  const resolvedSeasons = Object.keys(normalized)
    .map(Number)
    .sort((a, b) => a - b)
    .map((number) => seasonMeta.get(number) ?? { season_number: number })

  return { info: info ?? null, seasons: resolvedSeasons, episodes: normalized }
}

export function normalizeEpisode(entry: unknown): Episode | null {
  if (!entry || typeof entry !== 'object') return null
  const raw = entry as Record<string, unknown>
  // The id is the stream path segment — without it the episode is unplayable.
  const id = raw.id === undefined || raw.id === null ? '' : String(raw.id)
  if (!id) return null

  return {
    id,
    episode_num: toNumber(raw.episode_num) ?? 0,
    title: typeof raw.title === 'string' && raw.title ? raw.title : `Episode ${id}`,
    container_extension:
      typeof raw.container_extension === 'string' && raw.container_extension
        ? raw.container_extension
        : DEFAULT_CONTAINER,
    season: toNumber(raw.season) ?? 1,
    added: typeof raw.added === 'string' ? raw.added : undefined,
    info: (raw.info ?? undefined) as Episode['info']
  }
}

export function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

// ── Grouping ──────────────────────────────────────────────────────────────

export type Groupable = { category_id?: string; category_ids?: Array<string | number> }

/** Every category a title belongs to. Newer panels list several in
    `category_ids`; a title belongs to each of them, the same set a
    per-category request would have returned. */
export function titleCategoryIds(title: Groupable): string[] {
  const ids = new Set<string>()
  if (title.category_id) ids.add(String(title.category_id))
  if (Array.isArray(title.category_ids)) {
    for (const id of title.category_ids) ids.add(String(id))
  }
  return [...ids]
}

// Memoized per response array: the cache hands back the same array until it
// refetches, so a 28k-title library is grouped once per fetch rather than on
// every navigation.
const groupedCache = new WeakMap<object, ReadonlyMap<string, unknown[]>>()

export function groupByCategory<T extends Groupable>(titles: T[]): ReadonlyMap<string, T[]> {
  const cached = groupedCache.get(titles)
  if (cached) return cached as ReadonlyMap<string, T[]>

  const groups = new Map<string, T[]>()
  for (const title of titles) {
    for (const id of titleCategoryIds(title)) {
      let group = groups.get(id)
      if (!group) groups.set(id, (group = []))
      group.push(title)
    }
  }
  groupedCache.set(titles, groups)
  return groups
}

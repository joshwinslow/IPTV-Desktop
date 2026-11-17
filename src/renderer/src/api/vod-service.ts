import {
  cachedFetch,
  getCredentials,
  LONG_TTL_MS,
  SHORT_TTL_MS,
  xtreamAction,
  xtreamList
} from '@renderer/api/xtream-client'
import type { Category } from '@renderer/api/xtream-service'

// VOD half of the Xtream API: movies (get_vod_*) and series (get_series*).
// Two separate endpoint families that happen to browse alike — movies stream
// from /movie/, series episodes from /series/, and only series has the
// seasons/episodes layer.
//
// Every metadata field below is optional on purpose. Panel metadata is
// operator-scraped and the field naming drifts between panel versions
// (`releasedate` vs `releaseDate`, `tmdb_id` vs `tmdb`), so raw responses are
// typed loosely here and normalized once in titleMetadata.ts — no UI component
// should ever read these shapes directly.

// ── Movies ────────────────────────────────────────────────────────────────

export type VodStream = {
  num?: number
  name: string
  title?: string
  year?: string
  stream_type?: string
  stream_id: number
  stream_icon?: string
  rating?: string | number
  rating_5based?: string | number
  added?: string
  category_id?: string
  /** Newer panels list every category a title belongs to here. */
  category_ids?: Array<string | number>
  container_extension?: string
  custom_sid?: string
  direct_source?: string
  is_adult?: string
}

/** ffprobe output the panel caches per title — the audio codec is what lets
    the player pre-decide direct-play vs the ffmpeg proxy. */
export type StreamProbe = {
  codec_name?: string
  width?: number
  height?: number
  channels?: number
}

export type VodInfo = {
  info?: {
    movie_image?: string
    cover_big?: string
    backdrop_path?: string[]
    plot?: string
    description?: string
    cast?: string
    actors?: string
    director?: string
    genre?: string
    releasedate?: string
    releaseDate?: string
    release_date?: string
    rating?: string | number
    duration_secs?: number
    duration?: string
    tmdb_id?: string | number
    tmdb?: string | number
    youtube_trailer?: string
    bitrate?: number
    video?: StreamProbe
    audio?: StreamProbe
  }
  movie_data?: {
    stream_id?: number
    name?: string
    container_extension?: string
    added?: string
    category_id?: string
  }
}

export const getVodCategories = async (): Promise<Category[]> =>
  cachedFetch('vod-categories', SHORT_TTL_MS, (source) =>
    xtreamList<Category>(source, 'get_vod_categories')
  )

// The whole library in one request, grouped client-side, rather than one
// request per category. Measured against a 27.9k-title panel: 9.8 MB in
// ~300 ms — while the browse page's rows would otherwise need one call per
// category against a panel that 503s past ~12 concurrent. The per-category
// grids read from the same response, so opening one costs no request at all.

export const getAllVodStreams = async (): Promise<VodStream[]> =>
  cachedFetch('vod-streams:all', SHORT_TTL_MS, (source) =>
    xtreamList<VodStream>(source, 'get_vod_streams')
  )

/** category_id → titles, in panel order. */
export const getVodStreamsByCategory = async (): Promise<ReadonlyMap<string, VodStream[]>> =>
  groupByCategory(await getAllVodStreams())

export const getVodStreams = async (categoryId: string): Promise<VodStream[]> =>
  (await getVodStreamsByCategory()).get(categoryId) ?? []

export const getVodInfo = async (vodId: number): Promise<VodInfo> =>
  cachedFetch(`vod-info:${vodId}`, LONG_TTL_MS, async (source) => {
    const data = await xtreamAction<VodInfo | null>(source, 'get_vod_info', {
      vod_id: String(vodId)
    })
    // Panels answer an unknown id with `null`/`false` rather than a 404.
    return data && typeof data === 'object' ? data : {}
  })

// ── Series ────────────────────────────────────────────────────────────────

export type SeriesSummary = {
  series_id: number
  name: string
  title?: string
  cover?: string
  plot?: string
  cast?: string
  director?: string
  genre?: string
  releaseDate?: string
  releasedate?: string
  release_date?: string
  year?: string
  rating?: string | number
  rating_5based?: string | number
  backdrop_path?: string[]
  youtube_trailer?: string
  episode_run_time?: string | number
  last_modified?: string
  category_id?: string
  category_ids?: Array<string | number>
  tmdb_id?: string | number
  tmdb?: string | number
}

export type Season = {
  season_number: number
  name?: string
  overview?: string
  air_date?: string
  episode_count?: number
  cover?: string
  cover_big?: string
}

export type Episode = {
  /** Episode ids are strings on most panels and the stream path segment for
      `/series/{u}/{p}/{id}.{ext}` — never coerce to a number. */
  id: string
  episode_num: number
  title: string
  container_extension: string
  season: number
  added?: string
  info?: {
    movie_image?: string
    plot?: string
    duration_secs?: number
    duration?: string
    rating?: string | number
    releasedate?: string
    bitrate?: number
    video?: StreamProbe
    audio?: StreamProbe
  }
}

export type SeriesInfo = {
  info: SeriesSummary | null
  seasons: Season[]
  /** Keyed by season number as a string, ascending episode order. */
  episodes: Record<string, Episode[]>
}

export const getSeriesCategories = async (): Promise<Category[]> =>
  cachedFetch('series-categories', SHORT_TTL_MS, (source) =>
    xtreamList<Category>(source, 'get_series_categories')
  )

// Bulk for the same reason as getAllVodStreams (8k series measured at 6.7 MB
// in ~120 ms).
export const getAllSeries = async (): Promise<SeriesSummary[]> =>
  cachedFetch('series-list:all', SHORT_TTL_MS, (source) =>
    xtreamList<SeriesSummary>(source, 'get_series')
  )

export const getSeriesByCategory = async (): Promise<ReadonlyMap<string, SeriesSummary[]>> =>
  groupByCategory(await getAllSeries())

export const getSeriesList = async (categoryId: string): Promise<SeriesSummary[]> =>
  (await getSeriesByCategory()).get(categoryId) ?? []

export const getSeriesInfo = async (seriesId: number): Promise<SeriesInfo> =>
  cachedFetch(`series-info:${seriesId}`, LONG_TTL_MS, async (source) => {
    const raw = await xtreamAction<unknown>(source, 'get_series_info', {
      series_id: String(seriesId)
    })
    return normalizeSeriesInfo(raw)
  })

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
function normalizeSeriesInfo(raw: unknown): SeriesInfo {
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

function normalizeEpisode(entry: unknown): Episode | null {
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

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

// ── Grouping ──────────────────────────────────────────────────────────────

// Memoized per response array: the cache hands back the same array until it
// refetches, so a 28k-title library is grouped once per fetch rather than on
// every navigation.
const groupedCache = new WeakMap<object, ReadonlyMap<string, unknown[]>>()

function groupByCategory<T extends { category_id?: string; category_ids?: Array<string | number> }>(
  titles: T[]
): ReadonlyMap<string, T[]> {
  const cached = groupedCache.get(titles)
  if (cached) return cached as ReadonlyMap<string, T[]>

  const groups = new Map<string, T[]>()
  for (const title of titles) {
    // A title listed in several categories belongs to each of them — the same
    // set a per-category request would have returned.
    const ids = new Set<string>()
    if (title.category_id) ids.add(String(title.category_id))
    if (Array.isArray(title.category_ids)) {
      for (const id of title.category_ids) ids.add(String(id))
    }
    for (const id of ids) {
      let group = groups.get(id)
      if (!group) groups.set(id, (group = []))
      group.push(title)
    }
  }
  groupedCache.set(titles, groups)
  return groups
}

// ── Stream URLs ───────────────────────────────────────────────────────────
// Unlike live (`/live/…/{id}.m3u8`, an HLS manifest), VOD is a progressive
// file whose extension must match what the panel actually stores — asking for
// the wrong container 404s rather than transcoding.

const DEFAULT_CONTAINER = 'mp4'

export async function getMovieUrl(streamId: number, containerExtension?: string): Promise<string> {
  const { baseUrl, username, password } = await getCredentials()
  const ext = containerExtension || DEFAULT_CONTAINER
  return `${baseUrl}/movie/${username}/${password}/${streamId}.${ext}`
}

export async function getEpisodeUrl(
  episodeId: string,
  containerExtension?: string
): Promise<string> {
  const { baseUrl, username, password } = await getCredentials()
  const ext = containerExtension || DEFAULT_CONTAINER
  return `${baseUrl}/series/${username}/${password}/${episodeId}.${ext}`
}

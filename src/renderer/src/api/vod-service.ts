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

export const getVodStreams = async (categoryId: string): Promise<VodStream[]> =>
  cachedFetch(`vod-streams:${categoryId}`, SHORT_TTL_MS, (source) =>
    xtreamList<VodStream>(source, 'get_vod_streams', { category_id: categoryId })
  )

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

export const getSeriesList = async (categoryId: string): Promise<SeriesSummary[]> =>
  cachedFetch(`series-list:${categoryId}`, SHORT_TTL_MS, (source) =>
    xtreamList<SeriesSummary>(source, 'get_series', { category_id: categoryId })
  )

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

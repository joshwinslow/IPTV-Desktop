import {
  buildStreamUrl,
  cachedFetch,
  getCredentials,
  LONG_TTL_MS,
  SHORT_TTL_MS,
  xtreamAction,
  xtreamList
} from '@renderer/api/xtream-client'
import type { Category } from '@renderer/api/xtream-service'
import { buildVodCatalog, type VodCatalog } from '@renderer/api/vodGenres'
import { DEFAULT_CONTAINER, normalizeSeriesInfo } from '@renderer/api/vodNormalize'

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
  /** Sent by the panel on nearly every title (99.95% measured); the key to
      TMDB data. */
  tmdb_id?: string | number
  /** Not in the bulk movie list on the panels measured (only in
      `get_vod_info`); read if a panel does send it. */
  genre?: string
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
// Cached for LONG_TTL_MS: at ~10 MB a pull, re-downloading every five minutes
// of browsing costs far more than a library being half an hour behind.

export const getAllVodStreams = async (): Promise<VodStream[]> =>
  cachedFetch('vod-streams:all', LONG_TTL_MS, (source) =>
    xtreamList<VodStream>(source, 'get_vod_streams')
  )

/** The browse categories (genres plus the operator's non-genre categories)
    and every category id → titles, in panel order. See vodGenres.ts. */
export const getMovieCatalog = async (): Promise<VodCatalog<VodStream>> => {
  const [titles, categories] = await Promise.all([getAllVodStreams(), getVodCategories()])
  return buildVodCatalog('movie', titles, categories)
}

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
  cachedFetch('series-list:all', LONG_TTL_MS, (source) =>
    xtreamList<SeriesSummary>(source, 'get_series')
  )

export const getSeriesCatalog = async (): Promise<VodCatalog<SeriesSummary>> => {
  const [titles, categories] = await Promise.all([getAllSeries(), getSeriesCategories()])
  return buildVodCatalog('series', titles, categories)
}

export const getSeriesInfo = async (seriesId: number): Promise<SeriesInfo> =>
  cachedFetch(`series-info:${seriesId}`, LONG_TTL_MS, async (source) => {
    const raw = await xtreamAction<unknown>(source, 'get_series_info', {
      series_id: String(seriesId)
    })
    return normalizeSeriesInfo(raw)
  })

// ── Stream URLs ───────────────────────────────────────────────────────────
// Unlike live (`/live/…/{id}.m3u8`, an HLS manifest), VOD is a progressive
// file whose extension must match what the panel actually stores — asking for
// the wrong container 404s rather than transcoding.

export async function getMovieUrl(streamId: number, containerExtension?: string): Promise<string> {
  const ext = containerExtension || DEFAULT_CONTAINER
  return buildStreamUrl(await getCredentials(), 'movie', streamId, ext)
}

export async function getEpisodeUrl(
  episodeId: string,
  containerExtension?: string
): Promise<string> {
  const ext = containerExtension || DEFAULT_CONTAINER
  return buildStreamUrl(await getCredentials(), 'series', episodeId, ext)
}

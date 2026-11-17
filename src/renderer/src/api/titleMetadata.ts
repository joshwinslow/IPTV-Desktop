import type {
  Episode,
  SeriesInfo,
  SeriesSummary,
  VodInfo,
  VodStream
} from '@renderer/api/vod-service'

/**
 * The single normalization seam between raw panel JSON and every VOD UI
 * component. Nothing downstream reads panel responses directly.
 *
 * Two reasons it exists:
 *  1. Panel metadata is operator-scraped, so fields are missing, empty-string,
 *     numeric-as-string, or spelled differently between panel versions
 *     (`releasedate`/`releaseDate`, `tmdb_id`/`tmdb`, `plot`/`description`,
 *     `cast`/`actors`). Absorbing that here keeps the defensive reads in one
 *     file instead of scattered through JSX.
 *  2. It's where a future TMDB enrichment layer merges in — it would fill the
 *     same shape, so no component changes when it arrives.
 *
 * Every field but `title` is optional by construction: a title with nothing
 * but a name is a real case, and the UI must render it.
 */
export type TitleMetadata = {
  title: string
  year?: number
  plot?: string
  cast?: string[]
  director?: string
  genres?: string[]
  runtimeSecs?: number
  /** Normalized to a 0–10 scale regardless of which rating field it came from. */
  rating?: number
  posterUrl?: string
  backdropUrl?: string
  tmdbId?: number
  trailerUrl?: string
}

// ── Field coercion ────────────────────────────────────────────────────────
// Panels return "" and "0" for absent values at least as often as they omit
// the key, so "present" always means "present and meaningful" below.

function text(...candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim()
      if (trimmed && trimmed.toLowerCase() !== 'n/a') return trimmed
    }
  }
  return undefined
}

function num(...candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) return candidate
    if (typeof candidate === 'string' && candidate.trim() !== '') {
      const parsed = Number(candidate)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

/** Comma- or slash-separated lists — the panel's format for cast and genre. */
function list(value: unknown): string[] | undefined {
  const raw = text(value)
  if (!raw) return undefined
  const parts = raw
    .split(/\s*[,/|]\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
  return parts.length ? parts : undefined
}

/**
 * A 0 rating means "unrated" on every panel observed, not "rated zero" — so it
 * reads as absent. `rating_5based` is rescaled to keep one scale in the UI.
 */
function rating(tenBased: unknown, fiveBased: unknown): number | undefined {
  const ten = num(tenBased)
  if (ten !== undefined && ten > 0) return Math.min(10, ten)
  const five = num(fiveBased)
  if (five !== undefined && five > 0) return Math.min(10, five * 2)
  return undefined
}

/** Year from an explicit field, else the leading year of a release date. */
function year(...candidates: unknown[]): number | undefined {
  for (const candidate of candidates) {
    const raw = text(candidate)
    if (!raw) continue
    const match = raw.match(/\b(19|20)\d{2}\b/)
    if (match) return Number(match[0])
  }
  return undefined
}

/**
 * Many panels leave `year` empty and bake it into the name instead —
 * "28 Years Later: The Bone Temple (2026)". Split a trailing "(YYYY)" off so
 * the title reads clean and the year is still known (for display, and for
 * the browse rows' newest-first order). Only a *trailing* year counts: one
 * mid-title ("2012 (2009)"'s first number) is part of the name.
 */
function splitTitleYear(name: string | undefined): { title?: string; year?: number } {
  if (!name) return {}
  const match = name.match(/^(.*\S)\s*\(((?:19|20)\d{2})\)$/)
  return match ? { title: match[1], year: Number(match[2]) } : { title: name }
}

/** `duration_secs` when present, else parse the `HH:MM:SS` companion field. */
function runtime(durationSecs: unknown, duration: unknown): number | undefined {
  const secs = num(durationSecs)
  if (secs !== undefined && secs > 0) return secs

  const raw = text(duration)
  if (!raw) return undefined
  const parts = raw.split(':').map(Number)
  if (parts.some((part) => !Number.isFinite(part))) return undefined
  if (parts.length === 3) {
    const total = parts[0] * 3600 + parts[1] * 60 + parts[2]
    return total > 0 ? total : undefined
  }
  if (parts.length === 2) {
    const total = parts[0] * 60 + parts[1]
    return total > 0 ? total : undefined
  }
  return undefined
}

function firstUrl(value: unknown): string | undefined {
  if (Array.isArray(value)) return text(...value)
  return text(value)
}

function trailer(value: unknown): string | undefined {
  const raw = text(value)
  if (!raw) return undefined
  // Panels store either a bare YouTube id or a full watch URL.
  if (/^https?:\/\//i.test(raw)) return raw
  return /^[\w-]{11}$/.test(raw) ? `https://www.youtube.com/watch?v=${raw}` : undefined
}

// ── Movies ────────────────────────────────────────────────────────────────

/** List-payload only — what the poster grid can show without a detail call. */
export function fromVodStream(stream: VodStream): TitleMetadata {
  const named = splitTitleYear(text(stream.name, stream.title))
  return {
    title: named.title ?? 'Untitled',
    year: year(stream.year) ?? named.year,
    rating: rating(stream.rating, stream.rating_5based),
    posterUrl: text(stream.stream_icon)
  }
}

/** Detail payload, layered over the list entry the user clicked (which stays
    the better source for the poster the grid already loaded). */
export function fromVodInfo(raw: VodInfo, fallback?: VodStream): TitleMetadata {
  const info = raw.info ?? {}
  const base = fallback ? fromVodStream(fallback) : undefined

  const named = splitTitleYear(text(raw.movie_data?.name, fallback?.name, fallback?.title))

  return {
    title: named.title ?? base?.title ?? 'Untitled',
    year: year(fallback?.year, info.releasedate, info.releaseDate, info.release_date) ?? named.year,
    plot: text(info.plot, info.description),
    cast: list(info.cast ?? info.actors),
    director: text(info.director),
    genres: list(info.genre),
    runtimeSecs: runtime(info.duration_secs, info.duration),
    rating: rating(info.rating, fallback?.rating_5based) ?? base?.rating,
    posterUrl: text(info.movie_image, info.cover_big) ?? base?.posterUrl,
    backdropUrl: firstUrl(info.backdrop_path),
    tmdbId: num(info.tmdb_id, info.tmdb),
    trailerUrl: trailer(info.youtube_trailer)
  }
}

// ── Series ────────────────────────────────────────────────────────────────

export function fromSeriesSummary(series: SeriesSummary): TitleMetadata {
  const named = splitTitleYear(text(series.name, series.title))
  return {
    title: named.title ?? 'Untitled',
    year:
      year(series.year, series.releaseDate, series.releasedate, series.release_date) ?? named.year,
    plot: text(series.plot),
    cast: list(series.cast),
    director: text(series.director),
    genres: list(series.genre),
    // `episode_run_time` is per-episode minutes, the only runtime a series
    // summary carries.
    runtimeSecs: (num(series.episode_run_time) ?? 0) * 60 || undefined,
    rating: rating(series.rating, series.rating_5based),
    posterUrl: text(series.cover),
    backdropUrl: firstUrl(series.backdrop_path),
    tmdbId: num(series.tmdb_id, series.tmdb),
    trailerUrl: trailer(series.youtube_trailer)
  }
}

export function fromSeriesInfo(info: SeriesInfo, fallback?: SeriesSummary): TitleMetadata {
  const base = fallback ? fromSeriesSummary(fallback) : undefined
  if (!info.info) return base ?? { title: 'Untitled' }
  const detail = fromSeriesSummary(info.info)

  // Merge field-by-field rather than spreading: the detail call can return a
  // sparser record than the list entry, and a present-but-empty field there
  // must not blank out something the list already gave us.
  return {
    title: detail.title !== 'Untitled' ? detail.title : (base?.title ?? 'Untitled'),
    year: detail.year ?? base?.year,
    plot: detail.plot ?? base?.plot,
    cast: detail.cast ?? base?.cast,
    director: detail.director ?? base?.director,
    genres: detail.genres ?? base?.genres,
    runtimeSecs: detail.runtimeSecs ?? base?.runtimeSecs,
    rating: detail.rating ?? base?.rating,
    posterUrl: detail.posterUrl ?? base?.posterUrl,
    backdropUrl: detail.backdropUrl ?? base?.backdropUrl,
    tmdbId: detail.tmdbId ?? base?.tmdbId,
    trailerUrl: detail.trailerUrl ?? base?.trailerUrl
  }
}

export function fromEpisode(episode: Episode): TitleMetadata {
  const info = episode.info ?? {}
  return {
    title: episode.title,
    plot: text(info.plot),
    runtimeSecs: runtime(info.duration_secs, info.duration),
    rating: rating(info.rating, undefined),
    // Episode "posters" are 16:9 stills, not 2:3 art — callers rendering them
    // in a poster slot should account for that.
    posterUrl: text(info.movie_image),
    year: year(info.releasedate)
  }
}

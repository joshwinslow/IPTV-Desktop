import { useSyncExternalStore } from 'react'
import { movedTo } from '@renderer/lib/categoryOrder'
import type {
  TmdbCategoryDef,
  TmdbChart,
  TmdbGenre,
  TmdbKind,
  TmdbSource
} from '../../../shared/types'

// The TMDB tab's categories (docs/plans/genres-and-ratings.md, Part 1): one
// ordered list per kind, in display order. Global, not per source: a category
// doesn't depend on the provider, only its matches do. Not a viewing pref that
// a source switch should reset either, so it isn't a sourceScopedStore.
//
// A category's id encodes its whole source (`tmdb:genre:28`), so a route can
// fetch a category from the id alone: a removed category's old links and
// Continue Watching entries still open.

export type TmdbCategory = { id: string; source: TmdbSource; name: string }

const PREFIX = 'tmdb:'

export const CHART_NAMES: Record<TmdbChart, string> = {
  trending: 'Trending',
  popular: 'Popular',
  top_rated: 'Top Rated',
  now_playing: 'Now Playing',
  on_the_air: 'On the Air'
}

const PRESET_CHARTS: TmdbChart[] = ['trending', 'popular', 'top_rated']

export function isTmdbCategoryId(id: string): boolean {
  return id.startsWith(PREFIX)
}

export function tmdbCategoryId(source: TmdbSource): string {
  switch (source.type) {
    case 'chart':
      return `${PREFIX}chart:${source.chart}`
    case 'genre':
      return `${PREFIX}genre:${source.genreId}`
    case 'collection':
      return `${PREFIX}collection:${source.collectionId}`
    case 'keyword':
      return `${PREFIX}keyword:${source.keywordId}`
    case 'company':
      return `${PREFIX}company:${source.companyId}`
    case 'network':
      return `${PREFIX}network:${source.networkId}`
  }
}

const CHARTS = new Set<string>(Object.keys(CHART_NAMES))

/** The definition an id stands for, or undefined for a malformed id. Main
    validates again (kind limits included) before fetching. */
export function parseTmdbCategoryId(kind: TmdbKind, id: string): TmdbCategoryDef | undefined {
  if (!isTmdbCategoryId(id)) return undefined
  const [type, value, ...rest] = id.slice(PREFIX.length).split(':')
  if (rest.length || !value) return undefined
  if (type === 'chart') {
    return CHARTS.has(value) ? { kind, source: { type, chart: value as TmdbChart } } : undefined
  }
  if (!/^[1-9]\d{0,9}$/.test(value)) return undefined
  const n = Number(value)
  switch (type) {
    case 'genre':
      return { kind, source: { type, genreId: n } }
    case 'collection':
      return { kind, source: { type, collectionId: n } }
    case 'keyword':
      return { kind, source: { type, keywordId: n } }
    case 'company':
      return { kind, source: { type, companyId: n } }
    case 'network':
      return { kind, source: { type, networkId: n } }
    default:
      return undefined
  }
}

function category(source: TmdbSource, name: string): TmdbCategory {
  return { id: tmdbCategoryId(source), source, name }
}

/** What a kind starts with: Trending, Popular, Top Rated, then TMDB's genres. */
export function presetCategories(genres: readonly TmdbGenre[]): TmdbCategory[] {
  return [
    ...PRESET_CHARTS.map((chart) => category({ type: 'chart', chart }, CHART_NAMES[chart])),
    ...genres.map((g) => category({ type: 'genre', genreId: g.id }, g.name))
  ]
}

/** Added at the top, where a new category is easiest to find. A category
    already in the list moves there instead of appearing twice. */
export function withCategory(list: readonly TmdbCategory[], added: TmdbCategory): TmdbCategory[] {
  return [added, ...list.filter((c) => c.id !== added.id)]
}

export function withoutCategory(list: readonly TmdbCategory[], id: string): TmdbCategory[] {
  return list.filter((c) => c.id !== id)
}

export function movedToTop(list: readonly TmdbCategory[], id: string): TmdbCategory[] {
  const found = list.find((c) => c.id === id)
  return found ? [found, ...list.filter((c) => c.id !== id)] : [...list]
}

// ── Store ─────────────────────────────────────────────────────────────────
// `seeded` is stored with the list, so removing every category doesn't bring
// the presets back on the next visit.

type Stored = { seeded: boolean; categories: TmdbCategory[] }

const STORAGE_KEYS: Record<TmdbKind, string> = {
  movie: 'iptv-desktop-tmdb-categories-movie',
  series: 'iptv-desktop-tmdb-categories-series'
}

const EMPTY: Stored = { seeded: false, categories: [] }

function isCategory(value: unknown): value is TmdbCategory {
  if (!value || typeof value !== 'object') return false
  const c = value as Partial<TmdbCategory>
  return (
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    !!c.source &&
    typeof c.source === 'object' &&
    tmdbCategoryId(c.source) === c.id
  )
}

function load(kind: TmdbKind): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[kind])
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<Stored> | null
    return {
      seeded: parsed?.seeded === true,
      categories: Array.isArray(parsed?.categories) ? parsed.categories.filter(isCategory) : []
    }
  } catch {
    return EMPTY
  }
}

// Loaded on first use rather than at import, so the pure helpers above stay
// importable without localStorage.
const state: Partial<Record<TmdbKind, Stored>> = {}
const listeners = new Set<() => void>()

function get(kind: TmdbKind): Stored {
  return (state[kind] ??= load(kind))
}

function set(kind: TmdbKind, next: Stored): void {
  state[kind] = next
  try {
    localStorage.setItem(STORAGE_KEYS[kind], JSON.stringify(next))
  } catch {
    // Quota/storage failure: the list still updates for this session.
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTmdbCategoryState(kind: TmdbKind): Stored {
  return useSyncExternalStore(subscribe, () => get(kind))
}

/** Non-hook read, for route loaders. */
export function findTmdbCategory(kind: TmdbKind, id: string): TmdbCategory | undefined {
  return get(kind).categories.find((c) => c.id === id)
}

/** Seeds the presets once per kind; later calls do nothing. */
export function seedTmdbCategories(kind: TmdbKind, genres: readonly TmdbGenre[]): void {
  if (get(kind).seeded) return
  set(kind, { seeded: true, categories: presetCategories(genres) })
}

/** Replaces the list with the presets, for "Restore defaults". */
export function restoreTmdbPresets(kind: TmdbKind, genres: readonly TmdbGenre[]): void {
  set(kind, { seeded: true, categories: presetCategories(genres) })
}

export function addTmdbCategory(kind: TmdbKind, added: TmdbCategory): void {
  set(kind, { seeded: true, categories: withCategory(get(kind).categories, added) })
}

export function removeTmdbCategory(kind: TmdbKind, id: string): void {
  set(kind, { seeded: true, categories: withoutCategory(get(kind).categories, id) })
}

export function moveTmdbCategoryToTop(kind: TmdbKind, id: string): void {
  set(kind, { seeded: true, categories: movedToTop(get(kind).categories, id) })
}

/** A drag that ended with `activeId` over `overId`. */
export function moveTmdbCategory(kind: TmdbKind, activeId: string, overId: string): void {
  const categories = movedTo(get(kind).categories, (c) => c.id, activeId, overId)
  set(kind, { seeded: true, categories })
}

/** Charts each kind offers, in menu order (main enforces the same limits). */
export const KIND_CHARTS: Record<TmdbKind, TmdbChart[]> = {
  movie: ['trending', 'popular', 'top_rated', 'now_playing'],
  series: ['trending', 'popular', 'top_rated', 'on_the_air']
}

/**
 * TV networks offered when adding a series category. TMDB has no network
 * search, so this is a fixed list of the major ones; ids checked against
 * `/network/{id}` (Dec 22 2026).
 */
export const TMDB_NETWORKS: readonly { id: number; name: string }[] = [
  { id: 213, name: 'Netflix' },
  { id: 49, name: 'HBO' },
  { id: 3186, name: 'HBO Max' },
  { id: 2739, name: 'Disney+' },
  { id: 2552, name: 'Apple TV+' },
  { id: 1024, name: 'Prime Video' },
  { id: 453, name: 'Hulu' },
  { id: 4330, name: 'Paramount+' },
  { id: 3353, name: 'Peacock' },
  { id: 1112, name: 'Crunchyroll' },
  { id: 67, name: 'Showtime' },
  { id: 318, name: 'Starz' },
  { id: 174, name: 'AMC' },
  { id: 88, name: 'FX' },
  { id: 6, name: 'NBC' },
  { id: 16, name: 'CBS' },
  { id: 2, name: 'ABC' },
  { id: 19, name: 'FOX' },
  { id: 71, name: 'The CW' },
  { id: 4, name: 'BBC One' },
  { id: 332, name: 'BBC Two' },
  { id: 26, name: 'Channel 4' },
  { id: 9, name: 'ITV1' },
  { id: 2697, name: 'Acorn TV' },
  { id: 56, name: 'Cartoon Network' },
  { id: 80, name: 'Adult Swim' },
  { id: 13, name: 'Nickelodeon' },
  { id: 54, name: 'Disney Channel' },
  { id: 47, name: 'Comedy Central' },
  { id: 77, name: 'Syfy' },
  { id: 30, name: 'USA Network' },
  { id: 64, name: 'Discovery' },
  { id: 43, name: 'National Geographic' },
  { id: 65, name: 'History' }
]

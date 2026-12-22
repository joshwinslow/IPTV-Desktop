import type { TmdbResult } from '../../../shared/types'
import { meanVote, weightedRating } from '@renderer/lib/weightedRating'

// Matches a TMDB category's results to the library by `tmdb_id`
// (docs/plans/genres-and-ratings.md, Renderer). Pure: tested directly.

export type TmdbIdentified = { tmdb_id?: string | number; tmdb?: string | number; name?: string }

// Operators file alternate cuts under the original's tmdb_id ("ALT: The Dark
// Knight", the "Alt Cuts" category), so they'd sit next to it in every row.
const ALT_CUT = /^\s*alt\b/i

/** Which of a TMDB title's library entries stands for it: the first that
    isn't an alternate cut, in panel order. */
export function representative<T extends TmdbIdentified>(entries: readonly T[]): T {
  return entries.find((e) => !ALT_CUT.test(e.name ?? '')) ?? entries[0]
}

/** The title's TMDB id, or undefined when the panel left it empty or "0". */
export function tmdbIdOf(title: TmdbIdentified): number | undefined {
  for (const raw of [title.tmdb_id, title.tmdb]) {
    const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : NaN
    if (Number.isInteger(n) && n > 0) return n
  }
  return undefined
}

// Per library response, like groupByCategory: the response cache hands back
// the same array until it refetches.
const indexCache = new WeakMap<object, ReadonlyMap<number, readonly unknown[]>>()

/** tmdb_id → every library entry with it: HD and 4K copies and alternate
    cuts share one id. */
export function tmdbIndex<T extends TmdbIdentified>(
  titles: readonly T[]
): ReadonlyMap<number, readonly T[]> {
  const cached = indexCache.get(titles)
  if (cached) return cached as ReadonlyMap<number, readonly T[]>
  const index = new Map<number, T[]>()
  for (const title of titles) {
    const id = tmdbIdOf(title)
    if (id === undefined) continue
    const list = index.get(id)
    if (list) list.push(title)
    else index.set(id, [title])
  }
  indexCache.set(titles, index)
  return index
}

export type TmdbMatch<T> = {
  /** One library entry per matched result, in TMDB's order. */
  titles: T[]
  /** Each matched entry → its weighted rating; absent for unrated titles. */
  ratings: Map<T, number>
}

/**
 * The library entries a category's results stand for, in TMDB's order (rows
 * and grids then apply their own sort): one poster per TMDB title, so copies and alternate
 * cuts don't fill a row twice (the provider tab still lists every entry).
 * Results the library doesn't have are dropped. The
 * weighted rating's mean is taken over the matched results: those are the
 * titles the grid compares.
 */
export function matchTmdbResults<T extends TmdbIdentified>(
  results: readonly TmdbResult[],
  index: ReadonlyMap<number, readonly T[]>
): TmdbMatch<T> {
  const matched: { result: TmdbResult; title: T }[] = []
  const seen = new Set<number>()
  for (const result of results) {
    if (seen.has(result.id)) continue
    seen.add(result.id)
    const entries = index.get(result.id)
    if (entries?.length) matched.push({ result, title: representative(entries) })
  }
  const mean = meanVote(matched.map((m) => m.result))
  const titles: T[] = []
  const ratings = new Map<T, number>()
  for (const { result, title } of matched) {
    titles.push(title)
    const rating = weightedRating(result, mean)
    if (rating !== undefined) ratings.set(title, rating)
  }
  return { titles, ratings }
}

const matchCache = new WeakMap<object, WeakMap<object, TmdbMatch<unknown>>>()

/** matchTmdbResults, memoized per results array and index. */
export function matchTmdbCached<T extends TmdbIdentified>(
  results: readonly TmdbResult[],
  index: ReadonlyMap<number, readonly T[]>
): TmdbMatch<T> {
  let byIndex = matchCache.get(results)
  if (!byIndex) matchCache.set(results, (byIndex = new WeakMap()))
  let match = byIndex.get(index) as TmdbMatch<T> | undefined
  if (!match) byIndex.set(index, (match = matchTmdbResults(results, index)))
  return match
}

const SUB = /\b(sub|subs|subbed)\b/i
const DUB = /\b(dub|dubs|dubbed)\b/i

function shortLabel(name: string): string | undefined {
  if (ALT_CUT.test(name)) return 'Alt cut'
  const sub = SUB.test(name)
  const dub = DUB.test(name)
  if (sub !== dub) return sub ? 'Sub' : 'Dub'
  return undefined
}

/**
 * Labels for the versions of one title (entries sharing a tmdb_id), for the
 * detail page's version picker: "Sub" / "Dub" / "Alt cut" when every version
 * reads as one of them distinctly, otherwise the entries' own names.
 */
export function versionLabels(entries: readonly { name?: string }[]): string[] {
  const short = entries.map((e) => shortLabel(e.name ?? ''))
  if (short.every((l) => l !== undefined) && new Set(short).size === short.length) {
    return short as string[]
  }
  // One plain entry among labelled ones is the original ("Original" / "Alt cut").
  const plain = short.filter((l) => l === undefined).length
  const labelled = short.filter((l): l is string => l !== undefined)
  if (plain === 1 && new Set(labelled).size === labelled.length) {
    return short.map((l) => l ?? 'Original')
  }
  return entries.map((e, i) => e.name?.trim() || `Version ${i + 1}`)
}

import { type RowItem } from '@renderer/components/vod/PosterRow'

/** Titles per row before the "See all" tile. */
export const ROW_LIMIT = 20

/**
 * Picks a row's sample from a whole category: newest year first, higher rating
 * breaking ties, then title. Panel order can't be used — on the panels
 * measured it's effectively alphabetical, so every row would open on "10.0
 * Earthquake" and "2 Fast 2 Furious" — and `added` can't be either: one panel
 * stamped its entire 28k library within the same half hour (its import time).
 */
export function sampleRow<T>(titles: T[], toItem: (title: T) => RowItem): RowItem[] {
  return titles
    .map(toItem)
    .sort(
      (a, b) =>
        (b.year ?? 0) - (a.year ?? 0) ||
        (b.rating ?? 0) - (a.rating ?? 0) ||
        a.title.localeCompare(b.title)
    )
    .slice(0, ROW_LIMIT)
}

// Fixed poster widths rather than a column count: a row is a strip that runs
// off the right edge on purpose — the cut-off poster is what says "scroll me".
// Shared with the loading skeleton so it reserves exactly the same boxes.
export const POSTER_WIDTH = 'w-[128px] md:w-[144px] lg:w-[160px] xl:w-[176px] 2xl:w-[200px]'

// Mirrors POSTER_WIDTH for the srcset: at 2x that's 256–400 device px, which
// lands on TMDB's w342 / w500 rather than the panel's 600px original.
export const POSTER_SIZES =
  '(min-width: 1536px) 200px, (min-width: 1280px) 176px, (min-width: 1024px) 160px, (min-width: 768px) 144px, 128px'

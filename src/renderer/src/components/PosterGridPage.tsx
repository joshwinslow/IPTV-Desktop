import BreadCrumbs, { type Crumb } from '@renderer/components/BreadCrumbs'
import FilterInput from '@renderer/components/FilterInput'
import SortDropdown from '@renderer/components/SortDropdown'
import PosterTile, { type PosterRoute } from '@renderer/components/vod/PosterTile'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'
import {
  setVodSortMode,
  sortVodItems,
  useVodSortMode,
  VOD_SORT_OPTIONS
} from '@renderer/lib/vodSort'
import { useEffect, useMemo, useRef, useState } from 'react'

/**
 * One title in the grid, already normalized through titleMetadata.ts. Year and
 * rating aren't drawn on the tile, but drive the grid's sort (vodSort.ts).
 */
export type PosterItem = {
  id: number
  title: string
  posterUrl?: string
  year?: number
  rating?: number
  progressPct?: number
}

type Props = {
  crumbs: Crumb[]
  items: PosterItem[]
  to: PosterRoute
  categoryId: string
  /** Which remembered sort order applies — movies and series keep their own. */
  kind: VodKind
  /** Noun for the empty states, e.g. "movies" / "series". */
  noun: string
}

// Mirrors the column counts below (content width ≈ viewport minus sidebar and
// padding), so each cell downloads a TMDB size that's sharp but not oversized.
const GRID_SIZES =
  '(min-width: 1536px) 10vw, (min-width: 1280px) 11vw, (min-width: 1024px) 14vw, (min-width: 768px) 17vw, (min-width: 640px) 22vw, 30vw'

/**
 * Shared poster grid for the Movies and Series category routes. Same header /
 * scroll / snap-to-top behavior as CategoryGridPage, but a 2:3 artwork grid of
 * bare posters (PosterTile, the same tile as the browse rows) that steps up to
 * more columns than the category chips do.
 */
export default function PosterGridPage({
  crumbs,
  items,
  to,
  categoryId,
  kind,
  noun
}: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const sortMode = useVodSortMode(kind)
  const sortLabel = VOD_SORT_OPTIONS.find((o) => o.value === sortMode)?.label ?? ''

  // Sort the whole category once per mode, then filter the sorted list — so
  // typing in the filter box never re-sorts thousands of titles per keystroke.
  const sorted = useMemo(() => sortVodItems(items, sortMode), [items, sortMode])
  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    return trimmed ? sorted.filter((i) => i.title.toLowerCase().includes(trimmed)) : sorted
  }, [sorted, query])

  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [query, sortMode])

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={crumbs}
        actions={
          <div className="flex items-center gap-2">
            <FilterInput value={query} onChange={setQuery} placeholder="Search" />
            <div className="flex items-center px-1 py-1 rounded-full glass-panel">
              <SortDropdown
                ariaLabel={`Sort ${noun}: ${sortLabel}`}
                menuLabel={`Sort ${noun} by`}
                value={sortMode}
                options={VOD_SORT_OPTIONS}
                onChange={(mode) => setVodSortMode(kind, mode)}
              />
            </div>
          </div>
        }
      />

      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8"
      >
        {filtered.length === 0 ? (
          <p className="text-[13px] md:text-[14px] text-on-surface-variant">
            {query.trim() ? `No ${noun} match “${query.trim()}”.` : `No ${noun} in this category.`}
          </p>
        ) : (
          // Extra row gap: a started title's caption hangs below its poster,
          // and the hover lift + shadow need room before the next row.
          <div className="grid items-start grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-9 gap-x-2.5 gap-y-4 md:gap-x-3 md:gap-y-5 lg:gap-x-3 lg:gap-y-5 xl:gap-x-3.5 xl:gap-y-6 2xl:gap-x-4 2xl:gap-y-6 pt-1">
            {filtered.map((item) => (
              <PosterTile
                key={item.id}
                title={item.title}
                posterUrl={item.posterUrl}
                progressPct={item.progressPct}
                to={to}
                categoryId={categoryId}
                openId={item.id}
                sizes={GRID_SIZES}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

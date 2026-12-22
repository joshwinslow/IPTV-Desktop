import { type Crumb } from '@renderer/components/BreadCrumbs'
import PageLayout from '@renderer/components/PageLayout'
import FilterInput from '@renderer/components/FilterInput'
import SortDropdown, { glassPillIconButtonClass } from '@renderer/components/SortDropdown'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { ArrowDown01, ArrowDown10, ArrowDownAZ, ArrowDownZA } from 'lucide-react'
import PosterTile, { type PosterRoute } from '@renderer/components/vod/PosterTile'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'
import {
  setVodSortMode,
  sortVodItems,
  toggleVodSortDirection,
  useVodSortState,
  vodSortScope,
  VOD_SORT_DIRECTION_LABELS,
  VOD_SORT_OPTIONS
} from '@renderer/lib/vodSort'
import { isTmdbCategoryId } from '@renderer/lib/tmdbCategories'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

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
  /**
   * Which remembered sort order applies — movies and series keep their own,
   * and TMDB categories (by `categoryId`) a separate one, highest rated first.
   */
  kind: VodKind
  /** Noun for the empty states, e.g. "movies" / "series". */
  noun: string
  /** Filter text. Owned by the route (a `?q=` search param) so it survives navigation. */
  query: string
  onQueryChange: (query: string) => void
  /** Replaces "No {noun} in this category." for an empty grid. */
  emptyMessage?: string
}

// Mirrors COLUMN_STEPS below (content width ≈ viewport minus sidebar and
// padding), so each cell downloads a TMDB size that's sharp but not oversized.
const GRID_SIZES =
  '(min-width: 1536px) 10vw, (min-width: 1280px) 11vw, (min-width: 1024px) 14vw, (min-width: 768px) 17vw, (min-width: 640px) 22vw, 30vw'

// Tailwind's viewport breakpoints → column count, widest first. The count
// lives in JS (not grid-cols-* classes) because the grid is virtualized by
// row and has to know how many tiles make one.
const COLUMN_STEPS: [minWidth: number, columns: number][] = [
  [1536, 9],
  [1280, 8],
  [1024, 6],
  [768, 5],
  [640, 4]
]
const BASE_COLUMNS = 3

function columnsFor(viewportWidth: number): number {
  return COLUMN_STEPS.find(([min]) => viewportWidth >= min)?.[1] ?? BASE_COLUMNS
}

function useColumns(): number {
  const [columns, setColumns] = useState(() => columnsFor(window.innerWidth))
  useEffect(() => {
    const onResize = (): void => setColumns(columnsFor(window.innerWidth))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return columns
}

// Row gap per breakpoint, as padding under each row (rows are separate
// elements, so the CSS grid's own gap-y no longer sits between them). Extra
// room: a started title's caption hangs below its poster, and the hover lift
// + shadow need space before the next row. Mirrors the old gap-y-* steps; the
// matching column gap is the same classes' gap-x-*.
const ROW_PAD = 'pb-4 md:pb-5 lg:pb-5 xl:pb-6 2xl:pb-6'
const COL_GAP = 'gap-x-2.5 md:gap-x-3 lg:gap-x-3 xl:gap-x-3.5 2xl:gap-x-4'
// The same padding in px, for the first-paint row estimate (before measuring).
function rowPadFor(viewportWidth: number): number {
  if (viewportWidth >= 1280) return 24
  if (viewportWidth >= 768) return 20
  return 16
}
const OVERSCAN_ROWS = 3

/**
 * Shared poster grid for the Movies and Series category routes. Same header /
 * scroll / snap-to-top behavior as CategoryGridPage, but a 2:3 artwork grid of
 * bare posters (PosterTile, the same tile as the browse rows) that steps up to
 * more columns than the category chips do.
 *
 * Virtualized by row: a category can hold 14k+ titles, and building them all
 * cost ~1 s per open / sort / filter-clear and made scroll stutter (every
 * lazily loaded poster re-laid-out the whole page). Only the rows near the
 * viewport exist; rows are measured, because a started title's caption makes
 * its row taller.
 */
export default function PosterGridPage({
  crumbs,
  items,
  to,
  categoryId,
  kind,
  noun,
  query,
  onQueryChange,
  emptyMessage
}: Props): React.JSX.Element {
  const sortScope = vodSortScope(kind, isTmdbCategoryId(categoryId))
  const { mode: sortMode, reversed } = useVodSortState(sortScope)
  const sortLabel = VOD_SORT_OPTIONS.find((o) => o.value === sortMode)?.label ?? ''
  const [naturalLabel, reversedLabel] = VOD_SORT_DIRECTION_LABELS[sortMode]
  const orderLabel = reversed ? reversedLabel : naturalLabel
  const nextOrderLabel = reversed ? naturalLabel : reversedLabel
  // The icon shows the order currently applied: letters for Title, digits
  // (high→low for natural year/rating) for the numeric modes.
  const OrderIcon =
    sortMode === 'title'
      ? reversed
        ? ArrowDownZA
        : ArrowDownAZ
      : reversed
        ? ArrowDown01
        : ArrowDown10

  // Sort the whole category once per mode, then filter the sorted list — so
  // typing in the filter box never re-sorts thousands of titles per keystroke.
  const sorted = useMemo(() => sortVodItems(items, sortMode, reversed), [items, sortMode, reversed])
  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    return trimmed ? sorted.filter((i) => i.title.toLowerCase().includes(trimmed)) : sorted
  }, [sorted, query])

  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [query, sortMode, reversed])

  const columns = useColumns()
  const rowCount = Math.ceil(filtered.length / columns)
  const [contentWidth, setContentWidth] = useState(0)
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const style = getComputedStyle(el)
    const measure = (): void =>
      setContentWidth(
        el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      )
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Estimate one row from the layout math (column gap ≈ 12 px) so the total
  // height — and any restored scroll position — is close before rows measure.
  const estimateRow = (): number => {
    const cell = Math.max(0, contentWidth - (columns - 1) * 12) / columns
    return Math.round(cell * 1.5) + rowPadFor(window.innerWidth)
  }
  // React Compiler skips memoizing this component because of the virtualizer's
  // unstable function identities; nothing here is passed to a memoized child.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: estimateRow,
    overscan: OVERSCAN_ROWS
  })
  // Column count or width changed: cached row measurements are stale.
  useLayoutEffect(() => {
    virtualizer.measure()
  }, [virtualizer, columns, contentWidth])

  return (
    <PageLayout
      crumbs={crumbs}
      scrollRef={scrollRef}
      bodyClassName="pt-1"
      actions={
        <div className="flex items-center gap-2">
          <FilterInput value={query} onChange={onQueryChange} placeholder="Search" />
          <div className="flex items-center gap-0.5 px-1 py-1 rounded-full glass-panel">
            <SortDropdown
              ariaLabel={`Sort ${noun} by ${sortLabel}, ${orderLabel}`}
              menuLabel={`Sort ${noun} by`}
              value={sortMode}
              options={VOD_SORT_OPTIONS}
              onChange={(mode) => setVodSortMode(sortScope, mode)}
            />

            <div className="w-px h-4 bg-outline-variant/60" />

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => toggleVodSortDirection(sortScope)}
                  aria-label={`${orderLabel}. Switch to ${nextOrderLabel.toLowerCase()}`}
                  className={glassPillIconButtonClass}
                >
                  <OrderIcon className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">{orderLabel}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      }
    >
      {filtered.length === 0 ? (
        <p className="text-[13px] md:text-[14px] text-on-surface-variant">
          {query.trim()
            ? `No ${noun} match “${query.trim()}”.`
            : (emptyMessage ?? `No ${noun} in this category.`)}
        </p>
      ) : (
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((row) => (
            <div
              key={row.key}
              ref={virtualizer.measureElement}
              data-index={row.index}
              className={`absolute left-0 top-0 grid w-full items-start ${COL_GAP} ${ROW_PAD}`}
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                transform: `translateY(${row.start}px)`
              }}
            >
              {filtered.slice(row.index * columns, (row.index + 1) * columns).map((item) => (
                <PosterTile
                  key={item.id}
                  title={item.title}
                  posterUrl={item.posterUrl}
                  progressPct={item.progressPct}
                  to={to}
                  categoryId={categoryId}
                  openId={item.id}
                  fromQuery={query.trim() || undefined}
                  sizes={GRID_SIZES}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </PageLayout>
  )
}

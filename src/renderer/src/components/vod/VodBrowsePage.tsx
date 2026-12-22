import { type Category } from '@renderer/api/xtream-service'
import { type Crumb } from '@renderer/components/BreadCrumbs'
import PageLayout from '@renderer/components/PageLayout'
import PosterRow, { type RowItem } from '@renderer/components/vod/PosterRow'
import { type PosterRoute } from '@renderer/components/vod/PosterTile'
import SortableRows, { SortableRow } from '@renderer/components/vod/SortableRows'
import {
  hideCategory,
  moveCategory,
  moveCategoryToTop,
  orderedCategoryIds,
  resetCategory,
  unhideAllCategories,
  useCategoryOrder,
  useCategoryPrefs,
  type VodKind
} from '@renderer/lib/vodCategoryPrefs'
import { pageBodyPaddingClass, primaryCtaClass } from '@renderer/lib/uiClasses'
import { POSTER_WIDTH } from '@renderer/lib/vodRows'
import { cn } from '@/lib/utils'
import { ArrowUpToLine, ChevronDown, Eye, EyeOff } from 'lucide-react'
import { useMemo, useState } from 'react'

// The Movies / Series landing page: a stack of horizontal poster rows, one per
// category (Netflix / Hulu shape), instead of Live TV's category-card grid.
// Live TV keeps its grid because a live category leads to a guide; a VOD
// category leads to more posters, so showing some of them up front is the
// whole point. A row heading opens the category's full A–Z grid. Rows are
// dragged into the user's own order (SortableRows), saved per source.

type Props = {
  kind: VodKind
  crumbs: Crumb[]
  categories: Category[]
  /** category_id → that category's row sample (see sampleRow). */
  rows: ReadonlyMap<string, RowItem[]>
  /** category_id → titles in the whole category. */
  totals: ReadonlyMap<string, number>
  continueWatching: RowItem[]
  to: PosterRoute
  /** "movies" / "series", for the empty states. */
  noun: string
  /** Right side of the breadcrumb row: the TMDB / provider tab switch. */
  actions?: React.ReactNode
}

export default function VodBrowsePage({
  kind,
  crumbs,
  categories,
  rows,
  totals,
  continueWatching,
  to,
  noun,
  actions
}: Props): React.JSX.Element {
  const prefs = useCategoryPrefs(kind)
  const savedOrder = useCategoryOrder(kind)
  const [hiddenOpen, setHiddenOpen] = useState(false)

  const { order, ordered, hidden } = useMemo(() => {
    // The order covers every category, empty ones included, so a category
    // that's empty for a while keeps its place.
    const order = orderedCategoryIds(
      categories.map((c) => c.category_id),
      savedOrder,
      prefs
    )
    const byId = new Map(categories.map((c) => [c.category_id, c]))
    const hiddenIds = new Set(prefs.filter((p) => p.mode === 'hidden').map((p) => p.categoryId))
    // Categories with no titles never get a row: an empty strip under a
    // heading reads as a failed load, not as "nothing here".
    const shown = order
      .map((id) => byId.get(id))
      .filter((c): c is Category => c !== undefined && (totals.get(c.category_id) ?? 0) > 0)
    return {
      order,
      ordered: shown.filter((c) => !hiddenIds.has(c.category_id)),
      hidden: shown.filter((c) => hiddenIds.has(c.category_id))
    }
  }, [categories, totals, prefs, savedOrder])

  const nothingToShow = ordered.length === 0 && continueWatching.length === 0

  return (
    <PageLayout crumbs={crumbs} actions={actions}>
      {nothingToShow ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <p className="text-[14px] md:text-[15px] lg:text-[15px] xl:text-[16px] 2xl:text-[16px] font-semibold text-foreground">
            {hidden.length > 0 ? 'Every category is hidden' : `This source has no ${noun}`}
          </p>
          {hidden.length > 0 && (
            <button
              type="button"
              onClick={() => unhideAllCategories(kind)}
              className={cn('mt-1', primaryCtaClass)}
            >
              Show all categories
            </button>
          )}
        </div>
      ) : (
        <>
          {continueWatching.length > 0 && (
            <PosterRow heading="Continue Watching" items={continueWatching} to={to} />
          )}

          <SortableRows
            entries={ordered.map((c) => ({ id: c.category_id, name: c.category_name }))}
            onMove={(activeId, overId) => moveCategory(kind, order, activeId, overId)}
          >
            {ordered.map((category, i) => {
              const id = category.category_id
              return (
                <SortableRow key={id} id={id} name={category.category_name}>
                  {(handle) => (
                    <PosterRow
                      heading={category.category_name}
                      categoryId={id}
                      total={totals.get(id)}
                      items={rows.get(id) ?? []}
                      to={to}
                      dragHandle={handle}
                      actions={[
                        ...(i > 0
                          ? [
                              {
                                label: 'Move to Top',
                                icon: ArrowUpToLine,
                                onSelect: () => moveCategoryToTop(kind, order, id)
                              }
                            ]
                          : []),
                        { label: 'Hide', icon: EyeOff, onSelect: () => hideCategory(kind, id) }
                      ]}
                    />
                  )}
                </SortableRow>
              )
            })}
          </SortableRows>
        </>
      )}

      {/* Hidden categories stay recoverable from the page that hid them. */}
      {hidden.length > 0 && (
        <div className="mt-2 border-t border-outline-variant pt-4 md:pt-4 lg:pt-5 xl:pt-5 2xl:pt-6">
          <button
            type="button"
            onClick={() => setHiddenOpen((open) => !open)}
            aria-expanded={hiddenOpen}
            className="inline-flex items-center gap-1.5 rounded-md text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-on-surface-variant transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Hidden categories ({hidden.length})
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-3.5 md:size-4 lg:size-4 xl:size-[17px] 2xl:size-[18px] transition-transform',
                hiddenOpen && 'rotate-180'
              )}
            />
          </button>
          {hiddenOpen && (
            <ul className="mt-3 flex flex-wrap gap-2 md:gap-2 lg:gap-2.5 xl:gap-2.5 2xl:gap-3">
              {hidden.map((category) => (
                <li key={category.category_id}>
                  <button
                    type="button"
                    onClick={() => resetCategory(kind, category.category_id)}
                    aria-label={`Show ${category.category_name}`}
                    className="inline-flex items-center gap-1.5 rounded-full glass-card px-3 md:px-3 lg:px-3.5 xl:px-3.5 2xl:px-4 py-1.5 md:py-1.5 lg:py-2 xl:py-2 2xl:py-2 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Eye
                      aria-hidden="true"
                      className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-4 text-on-surface-variant"
                    />
                    {category.category_name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </PageLayout>
  )
}

/** Route pendingComponent: row-shaped placeholders while the library loads. */
export function VodBrowseSkeleton({ label }: { label: string }): React.JSX.Element {
  return (
    <div className="h-full flex flex-col overflow-hidden" role="status" aria-label={label}>
      <div className="h-[52px] flex-shrink-0" />
      <div className={cn('flex-1 min-h-0 overflow-hidden', pageBodyPaddingClass)}>
        {[0, 1, 2].map((row) => (
          <PosterRowSkeleton key={row} />
        ))}
      </div>
    </div>
  )
}

/** One placeholder row. With a heading, it stands in for a row still loading. */
export function PosterRowSkeleton({ heading }: { heading?: string }): React.JSX.Element {
  return (
    <div
      className="mb-6 md:mb-7 lg:mb-8 xl:mb-8 2xl:mb-9"
      role={heading ? 'status' : undefined}
      aria-label={heading ? `Loading ${heading}` : undefined}
    >
      {heading ? (
        <p className="mb-1.5 md:mb-2 lg:mb-2 xl:mb-2.5 2xl:mb-2.5 flex items-center min-h-8 text-[15px] md:text-[16px] lg:text-[17px] xl:text-[18px] 2xl:text-[19px] font-semibold tracking-tight text-on-surface-variant">
          {heading}
        </p>
      ) : (
        <div className="mb-2.5 h-4 md:h-4 lg:h-5 xl:h-5 2xl:h-5 w-32 md:w-36 lg:w-40 xl:w-44 2xl:w-48 rounded-md bg-surface-container-high motion-safe:animate-pulse" />
      )}
      <div className="flex gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-4 overflow-hidden motion-safe:animate-pulse">
        {Array.from({ length: 10 }, (_, i) => (
          <div
            key={i}
            className={cn(
              POSTER_WIDTH,
              'aspect-[2/3] flex-shrink-0 rounded-xl bg-surface-container'
            )}
          />
        ))}
      </div>
    </div>
  )
}

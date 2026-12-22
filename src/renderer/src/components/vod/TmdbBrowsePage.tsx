import { tmdbCategoryQuery, tmdbGenresQuery } from '@renderer/api/tmdb-service'
import {
  matchTmdbCached,
  tmdbIndex,
  type TmdbIdentified,
  type TmdbMatch
} from '@renderer/api/tmdbMatch'
import { type Crumb } from '@renderer/components/BreadCrumbs'
import PageLayout from '@renderer/components/PageLayout'
import AddTmdbCategoryDialog from '@renderer/components/vod/AddTmdbCategoryDialog'
import PosterRow, { type RowItem } from '@renderer/components/vod/PosterRow'
import { type PosterRoute } from '@renderer/components/vod/PosterTile'
import SortableRows, { SortableRow } from '@renderer/components/vod/SortableRows'
import { PosterRowSkeleton } from '@renderer/components/vod/VodBrowsePage'
import { queryClient } from '@renderer/lib/queryClient'
import {
  moveTmdbCategory,
  moveTmdbCategoryToTop,
  removeTmdbCategory,
  restoreTmdbPresets,
  seedTmdbCategories,
  useTmdbCategoryState
} from '@renderer/lib/tmdbCategories'
import { primaryCtaClass } from '@renderer/lib/uiClasses'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'
import { ROW_LIMIT } from '@renderer/lib/vodRows'
import {
  sortVodItems,
  useVodSortState,
  vodSortScope,
  type VodSortState
} from '@renderer/lib/vodSort'
import { cn } from '@/lib/utils'
import { useQueries, useQuery } from '@tanstack/react-query'
import { ArrowUpToLine, ListMinus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

// The TMDB tab of Movies / Series (docs/plans/genres-and-ratings.md): one row
// per TMDB category the user keeps, filled with the library titles that match
// it by tmdb_id. A row is the first ROW_LIMIT titles of its category's grid,
// in the grid's sort (TMDB scope, highest weighted rating first by default), so
// opening a category leads with what its row showed. Shown only with a key
// TMDB accepts; the provider tab (VodBrowsePage) is untouched and always has
// every title.

// Per match and sort: the row's items. Every match is one fetched category
// (≤ 500 results), and memoizing skips re-sorting each one on every render.
// An item depends only on its title and the row's category, both fixed for a
// match, so the cached items stay right; `decorate` (resume bars) runs after.
const rowCache = new WeakMap<object, { sort: VodSortState; items: RowItem[] }>()

function rowItems<T>(
  match: TmdbMatch<T>,
  sort: VodSortState,
  toRowItem: (title: T) => RowItem
): RowItem[] {
  const cached = rowCache.get(match)
  if (cached && cached.sort === sort) return cached.items
  const keyed = match.titles.map((value) => {
    const item = toRowItem(value)
    return { title: item.title, year: item.year, rating: match.ratings.get(value), item }
  })
  const items = sortVodItems(keyed, sort.mode, sort.reversed)
    .slice(0, ROW_LIMIT)
    .map((k) => k.item)
  rowCache.set(match, { sort, items })
  return items
}

type Props<T> = {
  kind: VodKind
  crumbs: Crumb[]
  actions?: React.ReactNode
  /** The whole library, in panel order. */
  titles: T[]
  toItem: (title: T, categoryId: string) => RowItem
  /** Adds what toItem can't know, e.g. a resume bar. */
  decorate?: (item: RowItem) => RowItem
  continueWatching: RowItem[]
  to: PosterRoute
  /** "movies" / "series", for the empty states. */
  noun: string
}

export default function TmdbBrowsePage<T extends TmdbIdentified>({
  kind,
  crumbs,
  actions,
  titles,
  toItem,
  decorate,
  continueWatching,
  to,
  noun
}: Props<T>): React.JSX.Element {
  const { seeded, categories } = useTmdbCategoryState(kind)
  const [adding, setAdding] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sort = useVodSortState(vodSortScope(kind, true))

  // Added categories go to the top, so that's where to look.
  const headerActions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setAdding(true)}
        disabled={!seeded}
        className="inline-flex items-center gap-1.5 rounded-full glass-panel px-3 md:px-3 lg:px-3.5 xl:px-3.5 2xl:px-4 py-2 md:py-2 lg:py-2 xl:py-2.5 2xl:py-2.5 text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[14px] font-semibold text-on-surface-variant transition-colors hover:text-foreground disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Plus aria-hidden="true" className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-4" />
        Add category
      </button>
      {actions}
      <AddTmdbCategoryDialog
        kind={kind}
        open={adding}
        onOpenChange={setAdding}
        titles={titles}
        existing={categories}
        onAdded={() => scrollRef.current?.scrollTo({ top: 0 })}
      />
    </div>
  )

  // Presets need TMDB's genre ids and names, so the first visit asks for them.
  const genres = useQuery({ ...tmdbGenresQuery(kind), enabled: !seeded })
  useEffect(() => {
    if (!seeded && genres.data) seedTmdbCategories(kind, genres.data)
  }, [kind, seeded, genres.data])

  const results = useQueries({
    queries: categories.map((c) => tmdbCategoryQuery({ kind, source: c.source }))
  })
  const index = tmdbIndex(titles)

  const [restoring, setRestoring] = useState(false)
  const restoreDefaults = (): void => {
    setRestoring(true)
    queryClient
      .fetchQuery(tmdbGenresQuery(kind))
      .then((list) => restoreTmdbPresets(kind, list))
      .catch(() => {})
      .finally(() => setRestoring(false))
  }

  const continueRow = continueWatching.length > 0 && (
    <PosterRow heading="Continue Watching" items={continueWatching} to={to} />
  )

  if (!seeded) {
    return (
      <PageLayout crumbs={crumbs} actions={headerActions} scrollRef={scrollRef}>
        {continueRow}
        {genres.isError ? (
          <Notice
            title="Couldn’t reach TMDB"
            detail="Check your connection. Your provider tab still has everything."
            action={{ label: 'Try again', onClick: () => void genres.refetch() }}
          />
        ) : (
          [0, 1, 2].map((row) => <PosterRowSkeleton key={row} />)
        )}
      </PageLayout>
    )
  }

  if (categories.length === 0) {
    return (
      <PageLayout crumbs={crumbs} actions={headerActions} scrollRef={scrollRef}>
        {continueRow}
        <Notice
          title="No TMDB categories"
          detail="You’ve removed them all."
          action={{
            label: restoring ? 'Restoring…' : 'Restore defaults',
            onClick: restoreDefaults,
            disabled: restoring
          }}
        />
      </PageLayout>
    )
  }

  const states = categories.map((category, i) => {
    const query = results[i]
    if (query?.isPending) return { category, index: i, status: 'pending' as const }
    if (!query?.data) return { category, index: i, status: 'failed' as const }
    return {
      category,
      index: i,
      status: 'done' as const,
      match: matchTmdbCached(query.data, index)
    }
  })
  const anyPending = states.some((s) => s.status === 'pending')
  const failed = states.filter((s) => s.status === 'failed').length
  const anyRow = states.some((s) => s.status === 'done' && s.match.titles.length > 0)

  // No matches, no row: same rule as the provider tab's empty categories. A
  // row still loading holds its place (and can be displaced) but can't be
  // picked up until it has posters.
  const visible = states.filter(
    (s) => s.status === 'pending' || (s.status === 'done' && s.match.titles.length > 0)
  )
  const rows = visible.map((state) => {
    const { category } = state
    if (state.status !== 'done') {
      return (
        <SortableRow key={category.id} id={category.id} name={category.name} draggable={false}>
          {() => <PosterRowSkeleton heading={category.name} />}
        </SortableRow>
      )
    }
    const sorted = rowItems(state.match, sort, (title) => toItem(title, category.id))
    const items = decorate ? sorted.map(decorate) : sorted
    return (
      <SortableRow key={category.id} id={category.id} name={category.name}>
        {(handle) => (
          <PosterRow
            heading={category.name}
            categoryId={category.id}
            total={state.match.titles.length}
            items={items}
            to={to}
            dragHandle={handle}
            actions={[
              ...(state.index > 0
                ? [
                    {
                      label: 'Move to Top',
                      icon: ArrowUpToLine,
                      onSelect: () => moveTmdbCategoryToTop(kind, category.id)
                    }
                  ]
                : []),
              {
                label: 'Remove',
                icon: ListMinus,
                onSelect: () => removeTmdbCategory(kind, category.id)
              }
            ]}
          />
        )}
      </SortableRow>
    )
  })

  const retryFailed = (): void => {
    results.forEach((query) => {
      if (query.isError) void query.refetch()
    })
  }

  return (
    <PageLayout crumbs={crumbs} actions={headerActions} scrollRef={scrollRef}>
      {continueRow}
      <SortableRows
        entries={visible.map((s) => ({ id: s.category.id, name: s.category.name }))}
        onMove={(activeId, overId) => moveTmdbCategory(kind, activeId, overId)}
      >
        {rows}
      </SortableRows>
      {!anyRow && !anyPending && (
        <Notice
          title={failed > 0 ? 'Couldn’t reach TMDB' : `No matching ${noun}`}
          detail={
            failed > 0
              ? 'Check your connection. Your provider tab still has everything.'
              : `None of these TMDB categories have ${noun} from this provider.`
          }
          action={failed > 0 ? { label: 'Try again', onClick: retryFailed } : undefined}
        />
      )}
    </PageLayout>
  )
}

function Notice({
  title,
  detail,
  action
}: {
  title: string
  detail: string
  action?: { label: string; onClick: () => void; disabled?: boolean }
}): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <p className="text-[14px] md:text-[15px] lg:text-[15px] xl:text-[16px] 2xl:text-[16px] font-semibold text-foreground">
        {title}
      </p>
      <p className="text-[13px] md:text-[13px] lg:text-[14px] xl:text-[14px] 2xl:text-[15px] text-on-surface-variant">
        {detail}
      </p>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className={cn('mt-2', primaryCtaClass, 'disabled:opacity-50')}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

import { tmdbCategoryQuery, tmdbGenresQuery, tmdbSearchQuery } from '@renderer/api/tmdb-service'
import { matchTmdbCached, tmdbIndex, type TmdbIdentified } from '@renderer/api/tmdbMatch'
import { Button } from '@renderer/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import {
  addTmdbCategory,
  CHART_NAMES,
  KIND_CHARTS,
  TMDB_NETWORKS,
  tmdbCategoryId,
  type TmdbCategory
} from '@renderer/lib/tmdbCategories'
import type { VodKind } from '@renderer/lib/vodCategoryPrefs'
import { cn } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { TmdbSearchType, TmdbSource } from '../../../../shared/types'

// "Add category" on the TMDB tab (docs/plans/genres-and-ratings.md, Managing
// categories). Fixed lists for genres, charts and networks (TMDB has no
// network search); a TMDB search for collections, keywords and studios.
// Picking one previews how many library titles it matches before adding:
// the preview is the category's real fetch, so an added row is then instant.

type PickerType = 'genre' | 'chart' | 'network' | TmdbSearchType

const TYPES: Record<VodKind, { value: PickerType; label: string }[]> = {
  movie: [
    { value: 'genre', label: 'Genres' },
    { value: 'chart', label: 'Charts' },
    { value: 'collection', label: 'Collections' },
    { value: 'keyword', label: 'Keywords' },
    { value: 'company', label: 'Studios' }
  ],
  series: [
    { value: 'genre', label: 'Genres' },
    { value: 'chart', label: 'Charts' },
    { value: 'network', label: 'Networks' },
    { value: 'keyword', label: 'Keywords' },
    { value: 'company', label: 'Studios' }
  ]
}

const SEARCH_HINTS: Record<TmdbSearchType, string> = {
  collection: 'A film series, e.g. Harry Potter',
  keyword: 'A theme, e.g. time travel',
  company: 'A studio, e.g. A24'
}

const SEARCH_DELAY_MS = 300
const MIN_QUERY = 2

type Candidate = { source: TmdbSource; name: string; detail?: string }

function searchSource(type: TmdbSearchType, id: number): TmdbSource {
  switch (type) {
    case 'collection':
      return { type, collectionId: id }
    case 'keyword':
      return { type, keywordId: id }
    case 'company':
      return { type, companyId: id }
  }
}

function isSearchType(type: PickerType): type is TmdbSearchType {
  return type === 'collection' || type === 'keyword' || type === 'company'
}

type Props<T> = {
  kind: VodKind
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The whole library, for the match preview. */
  titles: T[]
  /** Already on the tab: shown as added, not offered again. */
  existing: readonly TmdbCategory[]
  onAdded: () => void
}

export default function AddTmdbCategoryDialog<T extends TmdbIdentified>({
  open,
  onOpenChange,
  ...rest
}: Props<T>): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* A sheet in two panes, like System Settings: the kinds of category on
          the left, the choices on the right. No inner boxes or pills: the
          glass panel is the only surface. */}
      <DialogContent
        // Focus starts on the sheet, not its first tab: no focus ring on a
        // mouse open, and Tab still leads straight to the type list.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          ;(event.currentTarget as HTMLElement).focus()
        }}
        className="focus:outline-none max-w-[calc(100%-2rem)] sm:max-w-xl md:max-w-xl lg:max-w-2xl xl:max-w-2xl 2xl:max-w-3xl gap-0 p-0 overflow-hidden"
      >
        {/* Mounted inside the content, so every open starts fresh. */}
        <Picker {...rest} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const textClass = 'text-[13px] md:text-[13px] lg:text-[14px] xl:text-[14px] 2xl:text-[15px]'
const smallTextClass = 'text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[14px]'
const padXClass = 'px-5 md:px-5 lg:px-6 xl:px-6 2xl:px-7'
// The sidebar's selection: a blue tint, not a solid fill.
const rowClass =
  'flex w-full items-center gap-2 rounded-md px-2.5 md:px-2.5 lg:px-3 xl:px-3 2xl:px-3.5 py-1.5 md:py-1.5 lg:py-2 xl:py-2 2xl:py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
const activeClass =
  'bg-primary/12 text-primary-ink font-semibold shadow-[inset_0_1px_0_0_var(--glass-highlight)]'
const idleClass = 'text-foreground hover:bg-surface-container-high'

/** Up / Down / Home / End across a list's items, wrapping at neither end. */
function nextIndex(key: string, current: number, count: number): number | undefined {
  switch (key) {
    case 'ArrowDown':
      return Math.min(current + 1, count - 1)
    case 'ArrowUp':
      return Math.max(current - 1, 0)
    case 'Home':
      return 0
    case 'End':
      return count - 1
    default:
      return undefined
  }
}

function Picker<T extends TmdbIdentified>({
  kind,
  titles,
  existing,
  onAdded,
  close
}: Omit<Props<T>, 'open' | 'onOpenChange'> & { close: () => void }): React.JSX.Element {
  const [type, setType] = useState<PickerType>('genre')
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [selected, setSelected] = useState<Candidate | null>(null)
  // The one option in the tab order (roving tabindex); arrows move it.
  const [cursor, setCursor] = useState<string | null>(null)
  const uid = useId()
  const tabsRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [query])

  const searchType = isSearchType(type) ? type : undefined
  const genres = useQuery({ ...tmdbGenresQuery(kind), enabled: type === 'genre' })
  const search = useQuery({
    ...tmdbSearchQuery(searchType ?? 'keyword', debounced),
    enabled: !!searchType && debounced.length >= MIN_QUERY
  })

  const found: Candidate[] =
    type === 'genre'
      ? (genres.data ?? []).map((g) => ({ source: { type, genreId: g.id }, name: g.name }))
      : type === 'chart'
        ? KIND_CHARTS[kind].map((chart) => ({ source: { type, chart }, name: CHART_NAMES[chart] }))
        : type === 'network'
          ? TMDB_NETWORKS.map((n) => ({ source: { type, networkId: n.id }, name: n.name }))
          : searchType && debounced.length >= MIN_QUERY
            ? (search.data ?? []).map((r) => ({
                source: searchSource(searchType, r.id),
                name: r.name,
                detail: r.detail
              }))
            : []

  const added = new Set(existing.map((c) => c.id))
  // What can still be added first; the ones already on the tab after.
  const candidates = [
    ...found.filter((c) => !added.has(tmdbCategoryId(c.source))),
    ...found.filter((c) => added.has(tmdbCategoryId(c.source)))
  ]

  // The preview is the category's own fetch (cached for the row it becomes).
  const preview = useQuery({
    ...tmdbCategoryQuery({ kind, source: selected?.source ?? { type: 'chart', chart: 'popular' } }),
    enabled: !!selected
  })
  // Gated on a selection: a disabled query still returns cached data for its
  // placeholder key.
  const matches =
    selected && preview.data
      ? matchTmdbCached(preview.data, tmdbIndex(titles)).titles.length
      : undefined

  const changeType = (next: PickerType): void => {
    setType(next)
    setSelected(null)
    setCursor(null)
    setQuery('')
    setDebounced('')
  }

  const add = (): void => {
    if (!selected) return
    addTmdbCategory(kind, {
      id: tmdbCategoryId(selected.source),
      source: selected.source,
      name: selected.name
    })
    onAdded()
    close()
  }

  const listStatus =
    type === 'genre' && genres.isPending
      ? 'Loading genres…'
      : type === 'genre' && genres.isError
        ? 'Couldn’t reach TMDB.'
        : searchType && debounced.length < MIN_QUERY
          ? SEARCH_HINTS[searchType]
          : searchType && search.isPending
            ? 'Searching…'
            : searchType && search.isError
              ? 'Couldn’t reach TMDB.'
              : searchType && candidates.length === 0
                ? `Nothing on TMDB matches “${debounced}”.`
                : undefined

  const typeLabel = TYPES[kind].find((t) => t.value === type)?.label
  const ids = candidates.map((c) => tmdbCategoryId(c.source))
  const selectedId = selected ? tmdbCategoryId(selected.source) : null
  const cursorId =
    cursor !== null && ids.includes(cursor)
      ? cursor
      : selectedId !== null && ids.includes(selectedId)
        ? selectedId
        : (ids[0] ?? null)

  // What the selected row says on its right, in place of a separate line.
  const coverage = !selected
    ? undefined
    : preview.isPending
      ? 'Checking…'
      : preview.isError
        ? 'Couldn’t reach TMDB'
        : matches
          ? `${matches.toLocaleString()} in your library`
          : 'None in your library'

  const focusOption = (index: number): void => {
    listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[index]?.focus()
  }

  // Types are a vertical tab list: arrows move and switch (switching is cheap,
  // a fixed list or one cached genre call).
  const onTabsKey = (event: React.KeyboardEvent): void => {
    const options = TYPES[kind]
    const current = options.findIndex((o) => o.value === type)
    const next = nextIndex(event.key, current, options.length)
    if (next === undefined) return
    event.preventDefault()
    changeType(options[next].value)
    tabsRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }

  // Choices are a single-select list box. Arrows only move focus: selecting
  // runs the category's real fetch, so it waits for Enter / Space or a click.
  // Enter on the selection adds it.
  const onListKey = (event: React.KeyboardEvent): void => {
    const current = cursorId === null ? 0 : ids.indexOf(cursorId)
    const next = nextIndex(event.key, current, ids.length)
    if (next !== undefined) {
      event.preventDefault()
      setCursor(ids[next])
      focusOption(next)
      return
    }
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    const candidate = candidates[current]
    if (!candidate || added.has(ids[current])) return
    if (event.key === 'Enter' && ids[current] === selectedId && matches) add()
    else setSelected(candidate)
  }

  const activeTabId = `${uid}-tab-${type}`

  return (
    <>
      <DialogHeader
        className={cn(
          padXClass,
          'pt-5 md:pt-5 lg:pt-6 xl:pt-6 2xl:pt-7 pb-4 md:pb-4 lg:pb-5 xl:pb-5 2xl:pb-5'
        )}
      >
        <DialogTitle className="text-[16px] md:text-[16px] lg:text-[17px] xl:text-[17px] 2xl:text-[18px] leading-tight">
          Add a TMDB category
        </DialogTitle>
        <DialogDescription className={cn(textClass, 'text-on-surface-variant')}>
          Its row shows the {kind === 'movie' ? 'movies' : 'series'} from your provider that TMDB
          lists in it.
        </DialogDescription>
      </DialogHeader>

      {/* Fixed height, so switching types doesn't resize the sheet; capped
          by the window so a short one still shows the footer. */}
      <div className="flex h-72 md:h-80 lg:h-80 xl:h-96 2xl:h-[26rem] max-h-[55vh] border-y border-outline-variant">
        <div
          ref={tabsRef}
          role="tablist"
          aria-orientation="vertical"
          aria-label="Category type"
          onKeyDown={onTabsKey}
          className="flex w-36 md:w-36 lg:w-40 xl:w-44 2xl:w-48 flex-shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-outline-variant p-2 md:p-2 lg:p-2.5 xl:p-2.5 2xl:p-3"
        >
          {TYPES[kind].map((option) => {
            const active = option.value === type
            return (
              <button
                key={option.value}
                id={`${uid}-tab-${option.value}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`${uid}-panel`}
                tabIndex={active ? 0 : -1}
                onClick={() => {
                  if (!active) changeType(option.value)
                }}
                className={cn(
                  rowClass,
                  textClass,
                  active
                    ? activeClass
                    : 'text-on-surface-variant hover:bg-surface-container-high hover:text-foreground'
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>

        <div
          id={`${uid}-panel`}
          role="tabpanel"
          aria-labelledby={activeTabId}
          className="flex min-w-0 flex-1 flex-col"
        >
          {searchType && (
            <div className="px-2 md:px-2 lg:px-2.5 xl:px-2.5 2xl:px-3 pt-2 md:pt-2 lg:pt-2.5 xl:pt-2.5 2xl:pt-3">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 md:size-4 lg:size-4 xl:size-[17px] 2xl:size-[18px] text-on-surface-variant"
                />
                <Input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    // Down from the field goes into the results.
                    if (e.key === 'ArrowDown' && ids.length > 0) {
                      e.preventDefault()
                      setCursor(ids[0])
                      focusOption(0)
                    }
                  }}
                  placeholder={`Search ${typeLabel?.toLowerCase()}`}
                  aria-label={`Search TMDB ${typeLabel?.toLowerCase()}`}
                  maxLength={200}
                  className="pl-9 md:pl-9 lg:pl-9 xl:pl-10 2xl:pl-10"
                />
              </div>
            </div>
          )}

          {listStatus ? (
            <p
              role="status"
              className={cn(
                textClass,
                'flex flex-1 items-center justify-center px-8 text-center text-on-surface-variant'
              )}
            >
              {listStatus}
            </p>
          ) : (
            <div
              ref={listRef}
              role="listbox"
              aria-label={typeLabel}
              onKeyDown={onListKey}
              className="flex flex-1 flex-col overflow-y-auto p-2 md:p-2 lg:p-2.5 xl:p-2.5 2xl:p-3"
            >
              {candidates.map((candidate, i) => {
                const id = ids[i]
                const isAdded = added.has(id)
                const isSelected = id === selectedId
                return (
                  <div
                    key={id}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={isAdded || undefined}
                    tabIndex={id === cursorId ? 0 : -1}
                    onFocus={() => setCursor(id)}
                    onClick={() => {
                      if (!isAdded) setSelected(candidate)
                    }}
                    className={cn(
                      rowClass,
                      textClass,
                      'flex-shrink-0 select-none',
                      isAdded
                        ? 'cursor-default text-on-surface-variant'
                        : cn('cursor-pointer', isSelected ? activeClass : idleClass)
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{candidate.name}</span>
                    {isSelected && coverage ? (
                      <span
                        className={cn(
                          smallTextClass,
                          'flex-shrink-0 font-normal tabular-nums',
                          preview.isPending && 'animate-pulse motion-reduce:animate-none'
                        )}
                      >
                        {coverage}
                      </span>
                    ) : isAdded ? (
                      <span className={cn(smallTextClass, 'flex flex-shrink-0 items-center gap-1')}>
                        <Check
                          aria-hidden="true"
                          className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-4"
                        />
                        Added
                      </span>
                    ) : (
                      candidate.detail && (
                        <span
                          className={cn(smallTextClass, 'flex-shrink-0 text-on-surface-variant')}
                        >
                          {candidate.detail}
                        </span>
                      )
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* The row shows the coverage; this says it to screen readers. */}
      <p role="status" className="sr-only">
        {selected && coverage ? `${selected.name}: ${coverage}.` : ''}
      </p>

      <DialogFooter className={cn(padXClass, 'py-3.5 md:py-3.5 lg:py-4 xl:py-4 2xl:py-4.5')}>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button disabled={!matches} onClick={add} className="max-w-64">
          <span className="truncate">{selected ? `Add ${selected.name}` : 'Add'}</span>
        </Button>
      </DialogFooter>
    </>
  )
}

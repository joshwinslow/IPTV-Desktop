import { tmdbCategoryQuery, tmdbGenresQuery, tmdbSearchQuery } from '@renderer/api/tmdb-service'
import { matchTmdbCached, tmdbIndex, type TmdbIdentified } from '@renderer/api/tmdbMatch'
import SegmentedControl from '@renderer/components/SegmentedControl'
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
import { useEffect, useState } from 'react'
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
      <DialogContent className="max-w-lg">
        {/* Mounted inside the content, so every open starts fresh. */}
        <Picker {...rest} close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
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

  const candidates: Candidate[] =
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

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a TMDB category</DialogTitle>
        <DialogDescription>
          Shows the {kind === 'movie' ? 'movies' : 'series'} from your provider that are in it, in
          TMDB’s order.
        </DialogDescription>
      </DialogHeader>

      <SegmentedControl
        label="Category type"
        options={TYPES[kind]}
        value={type}
        onChange={changeType}
      />

      {searchType && (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-on-surface-variant"
          />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${TYPES[kind].find((t) => t.value === type)?.label.toLowerCase()}`}
            aria-label={`Search TMDB ${TYPES[kind].find((t) => t.value === type)?.label.toLowerCase()}`}
            maxLength={200}
            className="pl-9"
          />
        </div>
      )}

      <div className="h-64 overflow-y-auto rounded-xl border border-outline-variant">
        {listStatus ? (
          <p
            role="status"
            className="flex h-full items-center justify-center px-6 text-center text-[13px] text-on-surface-variant"
          >
            {listStatus}
          </p>
        ) : (
          <ul aria-label="Categories" className="p-1">
            {candidates.map((candidate) => {
              const id = tmdbCategoryId(candidate.source)
              const isAdded = added.has(id)
              const isSelected = selected !== null && tmdbCategoryId(selected.source) === id
              return (
                <li key={id}>
                  <button
                    type="button"
                    disabled={isAdded}
                    aria-pressed={isSelected}
                    onClick={() => setSelected(candidate)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isSelected
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-surface-container-high',
                      isAdded && 'cursor-default text-on-surface-variant hover:bg-transparent'
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{candidate.name}</span>
                    {candidate.detail && (
                      <span
                        className={cn(
                          'flex-shrink-0 text-[12px]',
                          isSelected ? 'text-primary-foreground/80' : 'text-on-surface-variant'
                        )}
                      >
                        {candidate.detail}
                      </span>
                    )}
                    {isAdded && (
                      <span className="flex flex-shrink-0 items-center gap-1 text-[12px]">
                        <Check aria-hidden="true" className="size-3.5" />
                        Added
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <p role="status" className="min-h-5 text-[13px] text-on-surface-variant">
        {!selected
          ? 'Pick one to see how much of your library it covers.'
          : preview.isPending
            ? `Checking ${selected.name} against your library…`
            : preview.isError
              ? 'Couldn’t reach TMDB.'
              : matches
                ? `${selected.name}: ${matches.toLocaleString()} in your library`
                : `Nothing in your library is in ${selected.name}.`}
      </p>

      <DialogFooter>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
        <Button disabled={!matches} onClick={add}>
          Add
        </Button>
      </DialogFooter>
    </>
  )
}

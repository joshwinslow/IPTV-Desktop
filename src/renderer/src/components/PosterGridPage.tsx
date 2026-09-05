import BreadCrumbs, { type Crumb } from '@renderer/components/BreadCrumbs'
import FilterInput from '@renderer/components/FilterInput'
import PosterCard, { type PosterRoute } from '@renderer/components/PosterCard'
import { useEffect, useMemo, useRef, useState } from 'react'

/** One title in the grid, already normalized through titleMetadata.ts. */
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
  /** Noun for the empty states, e.g. "movies" / "series". */
  noun: string
}

/**
 * Shared poster grid for the Movies and Series category routes. Same header /
 * scroll / snap-to-top behavior as CategoryGridPage, but a 2:3 artwork grid
 * that steps up to more columns than the category chips do — posters read fine
 * much smaller than a two-line text card does.
 */
export default function PosterGridPage({
  crumbs,
  items,
  to,
  categoryId,
  noun
}: Props): React.JSX.Element {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    const base = trimmed ? items.filter((i) => i.title.toLowerCase().includes(trimmed)) : items
    return [...base].sort((a, b) => a.title.localeCompare(b.title))
  }, [items, query])

  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [query])

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={crumbs}
        actions={<FilterInput value={query} onChange={setQuery} placeholder="Search" />}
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
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-9 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
            {filtered.map((item) => (
              <PosterCard
                key={item.id}
                title={item.title}
                posterUrl={item.posterUrl}
                year={item.year}
                rating={item.rating}
                progressPct={item.progressPct}
                to={to}
                categoryId={categoryId}
                openId={item.id}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

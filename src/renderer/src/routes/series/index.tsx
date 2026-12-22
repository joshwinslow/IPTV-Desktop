import { fromSeriesSummary } from '@renderer/api/titleMetadata'
import { getSeriesCatalog, type SeriesSummary } from '@renderer/api/vod-service'
import { LONG_TTL_MS } from '@renderer/api/xtream-client'
import { type Category } from '@renderer/api/xtream-service'
import { type RowItem } from '@renderer/components/vod/PosterRow'
import TmdbBrowsePage from '@renderer/components/vod/TmdbBrowsePage'
import VodBrowsePage, { VodBrowseSkeleton } from '@renderer/components/vod/VodBrowsePage'
import VodTabs, { type VodTab } from '@renderer/components/vod/VodTabs'
import { ensureTmdbStatus, isTmdbUsable, useTmdbStatus } from '@renderer/lib/tmdb'
import { sampleRowsCached } from '@renderer/lib/vodRows'
import { useWatchProgress } from '@renderer/lib/watchProgress'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMemo } from 'react'

type LoaderResult = {
  categories: Category[]
  byCategory: ReadonlyMap<string, SeriesSummary[]>
  titles: SeriesSummary[]
}

// The TMDB tab is the default once a key works, so only the provider tab is
// spelled out in the URL.
type SearchParams = { tab?: 'provider' }

function toItem(series: SeriesSummary, categoryId: string): RowItem {
  const meta = fromSeriesSummary(series)
  return {
    id: series.series_id,
    categoryId,
    title: meta.title,
    posterUrl: meta.posterUrl,
    year: meta.year,
    rating: meta.rating
  }
}

const RouteComponent = (): React.JSX.Element => {
  const { categories, byCategory, titles } = Route.useLoaderData()
  const { tab: tabParam } = Route.useSearch()
  const navigate = useNavigate({ from: '/series/' })
  const watchProgress = useWatchProgress()
  const tmdb = isTmdbUsable(useTmdbStatus())
  const tab: VodTab = tmdb && tabParam !== 'provider' ? 'tmdb' : 'provider'

  const { samples: rows, totals, byId } = sampleRowsCached(byCategory, toItem, (s) => s.series_id)

  // One poster per show, not per episode: progress is recorded per episode,
  // so a binge would otherwise fill the row with the same series. The list is
  // most-recent-first, so the first episode seen per show is the one to resume.
  const continueWatching = useMemo(() => {
    const seen = new Set<number>()
    const items: RowItem[] = []
    for (const entry of watchProgress) {
      if (entry.kind !== 'episode' || entry.seriesId === undefined) continue
      if (seen.has(entry.seriesId)) continue
      seen.add(entry.seriesId)
      // The stored poster is often the episode's 16:9 still; the show's own
      // 2:3 cover from the library fits the slot.
      const summary = byId.get(entry.seriesId)
      const meta = summary ? fromSeriesSummary(summary) : undefined
      items.push({
        id: entry.seriesId,
        categoryId: entry.categoryId,
        title: meta?.title ?? entry.seriesTitle ?? entry.title,
        posterUrl: meta?.posterUrl ?? entry.posterUrl,
        progressPct:
          entry.durationSecs > 0 ? (entry.positionSecs / entry.durationSecs) * 100 : undefined
      })
    }
    return items
  }, [watchProgress, byId])

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Series' }]
  // No tab bar without a working key: just the provider page, as before.
  const actions = tmdb && (
    <VodTabs
      value={tab}
      onChange={(next) =>
        void navigate({ search: next === 'provider' ? { tab: 'provider' } : {}, replace: true })
      }
    />
  )

  if (tab === 'tmdb') {
    return (
      <TmdbBrowsePage
        kind="series"
        crumbs={crumbs}
        actions={actions}
        titles={titles}
        toItem={toItem}
        continueWatching={continueWatching}
        to="/series/$categoryId"
        noun="series"
      />
    )
  }

  return (
    <VodBrowsePage
      kind="series"
      crumbs={crumbs}
      actions={actions}
      categories={categories}
      rows={rows}
      totals={totals}
      continueWatching={continueWatching}
      to="/series/$categoryId"
      noun="series"
    />
  )
}

export const Route = createFileRoute('/series/')({
  component: RouteComponent,
  staleTime: LONG_TTL_MS,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    tab: search.tab === 'provider' ? 'provider' : undefined
  }),
  loader: async (): Promise<LoaderResult> => {
    // The key's status first, so the first render already knows its tab.
    const [{ categories, groups, titles }] = await Promise.all([
      getSeriesCatalog(),
      ensureTmdbStatus()
    ])
    return { categories, byCategory: groups, titles }
  },
  pendingComponent: () => <VodBrowseSkeleton label="Loading series" />
})

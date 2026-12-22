import { fromVodStream } from '@renderer/api/titleMetadata'
import { getMovieCatalog, type VodStream } from '@renderer/api/vod-service'
import { LONG_TTL_MS } from '@renderer/api/xtream-client'
import { type Category } from '@renderer/api/xtream-service'
import { type RowItem } from '@renderer/components/vod/PosterRow'
import TmdbBrowsePage from '@renderer/components/vod/TmdbBrowsePage'
import VodBrowsePage, { VodBrowseSkeleton } from '@renderer/components/vod/VodBrowsePage'
import VodTabs, { type VodTab } from '@renderer/components/vod/VodTabs'
import { ensureTmdbStatus, isTmdbUsable, useTmdbStatus } from '@renderer/lib/tmdb'
import { sampleRowsCached } from '@renderer/lib/vodRows'
import { progressKey, useWatchProgress, useWatchProgressMap } from '@renderer/lib/watchProgress'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo } from 'react'

type LoaderResult = {
  categories: Category[]
  byCategory: ReadonlyMap<string, VodStream[]>
  titles: VodStream[]
}

// The TMDB tab is the default once a key works, so only the provider tab is
// spelled out in the URL.
type SearchParams = { tab?: 'provider' }

function toItem(movie: VodStream, categoryId: string): RowItem {
  const meta = fromVodStream(movie)
  return {
    id: movie.stream_id,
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
  const navigate = useNavigate({ from: '/movies/' })
  const watchProgress = useWatchProgress()
  const progressMap = useWatchProgressMap()
  const tmdb = isTmdbUsable(useTmdbStatus())
  const tab: VodTab = tmdb && tabParam !== 'provider' ? 'tmdb' : 'provider'

  const decorate = useCallback(
    (item: RowItem): RowItem => {
      const progress = progressMap.get(progressKey('movie', item.id))
      return progress && progress.durationSecs > 0
        ? { ...item, progressPct: (progress.positionSecs / progress.durationSecs) * 100 }
        : item
    },
    [progressMap]
  )

  // Sampled once per library fetch — the expensive part (normalizing and
  // sorting every title) doesn't depend on watch progress.
  const { samples, totals, byId } = sampleRowsCached(byCategory, toItem, (m) => m.stream_id)

  // Cheap second pass: resume bars on the ~20 posters per row only.
  const rows = useMemo(() => {
    const withProgress = new Map<string, RowItem[]>()
    for (const [id, items] of samples) withProgress.set(id, items.map(decorate))
    return withProgress
  }, [samples, decorate])

  const continueWatching = useMemo(
    () =>
      watchProgress
        .filter((entry) => entry.kind === 'movie')
        .map((entry) => {
          // Prefer the library's current entry: titles recorded before the
          // year was split out of names still read "Title (2026)".
          const movie = byId.get(Number(entry.id))
          const meta = movie ? fromVodStream(movie) : undefined
          return {
            id: Number(entry.id),
            categoryId: entry.categoryId,
            title: meta?.title ?? entry.title,
            posterUrl: meta?.posterUrl ?? entry.posterUrl,
            progressPct:
              entry.durationSecs > 0 ? (entry.positionSecs / entry.durationSecs) * 100 : undefined
          }
        }),
    [watchProgress, byId]
  )

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Movies' }]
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
        kind="movie"
        crumbs={crumbs}
        actions={actions}
        titles={titles}
        toItem={toItem}
        decorate={decorate}
        continueWatching={continueWatching}
        to="/movies/$categoryId"
        noun="movies"
      />
    )
  }

  return (
    <VodBrowsePage
      kind="movie"
      crumbs={crumbs}
      actions={actions}
      categories={categories}
      rows={rows}
      totals={totals}
      continueWatching={continueWatching}
      to="/movies/$categoryId"
      noun="movies"
    />
  )
}

export const Route = createFileRoute('/movies/')({
  component: RouteComponent,
  staleTime: LONG_TTL_MS,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    tab: search.tab === 'provider' ? 'provider' : undefined
  }),
  loader: async (): Promise<LoaderResult> => {
    // The key's status first, so the first render already knows its tab.
    const [{ categories, groups, titles }] = await Promise.all([
      getMovieCatalog(),
      ensureTmdbStatus()
    ])
    return { categories, byCategory: groups, titles }
  },
  pendingComponent: () => <VodBrowseSkeleton label="Loading movies" />
})

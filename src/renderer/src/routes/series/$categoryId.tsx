import { fromSeriesInfo, fromSeriesSummary } from '@renderer/api/titleMetadata'
import {
  getEpisodeUrl,
  getSeriesCategories,
  getSeriesInfo,
  getSeriesList,
  type Episode,
  type SeriesSummary
} from '@renderer/api/vod-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import PosterGridPage from '@renderer/components/PosterGridPage'
import SeasonEpisodeList from '@renderer/components/vod/SeasonEpisodeList'
import VodDetail from '@renderer/components/vod/VodDetail'
import VodPlayer from '@renderer/components/vod/VodPlayer'
import { needsProxy } from '@renderer/lib/mediaProxy'
import { useActiveSource } from '@renderer/lib/sources'
import { progressKey, recordProgress, useWatchProgressMap } from '@renderer/lib/watchProgress'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

type LoaderResult = { series: SeriesSummary[]; categoryId: string; categoryName: string }
// `q` is the grid's filter; it rides along into the detail view so the
// category breadcrumb can restore it.
type SearchParams = { open?: number; q?: string }

const SERIES_INFO_STALE_MS = 30 * 60 * 1000

function SeriesDetail({
  summary,
  categoryId,
  categoryName,
  filterQuery
}: {
  summary: SeriesSummary
  categoryId: string
  categoryName: string
  filterQuery?: string
}): React.JSX.Element {
  const router = useRouter()
  const [playingEpisode, setPlayingEpisode] = useState<Episode | null>(null)
  const progressMap = useWatchProgressMap()
  const episodeResume = playingEpisode
    ? progressMap.get(progressKey('episode', playingEpisode.id))
    : undefined

  // Under ['source', id] like every other panel response, so a source switch
  // or credential edit never serves another source's show for the same id.
  const sourceId = useActiveSource()?.id

  const { data: info, isLoading } = useQuery({
    queryKey: ['source', sourceId, 'series-info', summary.series_id],
    queryFn: () => getSeriesInfo(summary.series_id),
    staleTime: SERIES_INFO_STALE_MS
  })

  const metadata = useMemo(
    () => (info ? fromSeriesInfo(info, summary) : fromSeriesSummary(summary)),
    [info, summary]
  )

  const { data: streamUrl } = useQuery({
    queryKey: [
      'source',
      sourceId,
      'episode-url',
      playingEpisode?.id,
      playingEpisode?.container_extension
    ],
    queryFn: () => getEpisodeUrl(playingEpisode!.id, playingEpisode!.container_extension),
    enabled: !!playingEpisode,
    staleTime: SERIES_INFO_STALE_MS
  })

  if (playingEpisode && streamUrl) {
    return (
      <div className="h-full flex flex-col">
        <BreadCrumbs
          crumbs={[
            { label: 'Home', to: '/' },
            { label: 'Series', to: '/series' },
            {
              label: categoryName,
              to: '/series/$categoryId',
              params: { categoryId },
              search: filterQuery ? { q: filterQuery } : undefined
            },
            { label: metadata.title },
            { label: playingEpisode.title }
          ]}
        />
        <div className="flex-1 min-h-0 px-6 md:px-7 lg:px-8 pb-6 md:pb-7 lg:pb-8">
          <div className="h-full w-full overflow-hidden rounded-2xl">
            <VodPlayer
              src={streamUrl}
              title={`${metadata.title} — ${playingEpisode.title}`}
              durationSecs={playingEpisode.info?.duration_secs}
              startAtSecs={episodeResume?.positionSecs}
              // Container and codecs are per-episode, not per-series.
              initialUseProxy={needsProxy(
                playingEpisode.container_extension,
                playingEpisode.info?.audio?.codec_name
              )}
              onClose={() => setPlayingEpisode(null)}
              onProgress={(positionSecs, durationSecs) =>
                recordProgress({
                  kind: 'episode',
                  id: playingEpisode.id,
                  title: playingEpisode.title,
                  posterUrl: playingEpisode.info?.movie_image ?? metadata.posterUrl,
                  categoryId,
                  positionSecs,
                  durationSecs,
                  seriesId: summary.series_id,
                  seriesTitle: metadata.title
                })
              }
            />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={[
          { label: 'Home', to: '/' },
          { label: 'Series', to: '/series' },
          {
            label: categoryName,
            to: '/series/$categoryId',
            params: { categoryId },
            search: filterQuery ? { q: filterQuery } : undefined
          },
          { label: metadata.title }
        ]}
      />
      <div className="flex-1 min-h-0 overflow-y-auto px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8">
        <VodDetail
          metadata={metadata}
          loading={isLoading}
          back={{ label: `Back to ${categoryName}`, onClick: () => router.history.back() }}
        >
          {info ? (
            <SeasonEpisodeList
              series={info}
              onPlay={setPlayingEpisode}
              progressFor={(episode) => {
                const entry = progressMap.get(progressKey('episode', episode.id))
                if (!entry || entry.durationSecs <= 0) return undefined
                return (entry.positionSecs / entry.durationSecs) * 100
              }}
            />
          ) : (
            <p className="text-[13px] md:text-[14px] text-on-surface-variant animate-pulse">
              Loading episodes…
            </p>
          )}
        </VodDetail>
      </div>
    </div>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const { series, categoryId, categoryName } = Route.useLoaderData()
  const { open, q } = Route.useSearch()
  const navigate = useNavigate({ from: '/series/$categoryId' })

  const selected = useMemo(
    () => (open === undefined ? undefined : series.find((s) => s.series_id === open)),
    [series, open]
  )

  if (selected) {
    // Keyed by series: without it, moving between two series' detail pages
    // (a `?open=` change, same component position) would carry over the
    // previous one's selected season and in-flight episode playback.
    return (
      <SeriesDetail
        key={selected.series_id}
        summary={selected}
        categoryId={categoryId}
        categoryName={categoryName}
        filterQuery={q}
      />
    )
  }

  return (
    <PosterGridPage
      crumbs={[
        { label: 'Home', to: '/' },
        { label: 'Series', to: '/series' },
        { label: categoryName }
      ]}
      items={series.map((entry) => {
        const meta = fromSeriesSummary(entry)
        return {
          id: entry.series_id,
          title: meta.title,
          posterUrl: meta.posterUrl,
          year: meta.year,
          rating: meta.rating
        }
      })}
      to="/series/$categoryId"
      categoryId={categoryId}
      kind="series"
      noun="series"
      query={q ?? ''}
      onQueryChange={(next) => void navigate({ search: { q: next || undefined }, replace: true })}
    />
  )
}

export const Route = createFileRoute('/series/$categoryId')({
  component: RouteComponent,
  // Matches the library's LONG_TTL_MS cache, which this route reads from.
  staleTime: 30 * 60 * 1000,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    open: search.open === undefined ? undefined : Number(search.open as string | number),
    q: typeof search.q === 'string' && search.q ? search.q : undefined
  }),
  loader: async ({ params }): Promise<LoaderResult> => {
    const [series, categories] = await Promise.all([
      getSeriesList(params.categoryId),
      getSeriesCategories()
    ])
    const categoryName =
      categories.find((c) => c.category_id === params.categoryId)?.category_name ??
      params.categoryId
    return { series, categoryId: params.categoryId, categoryName }
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading series…</p>
    </div>
  )
})

import { fromSeriesInfo, fromSeriesSummary } from '@renderer/api/titleMetadata'
import {
  getEpisodeUrl,
  getSeriesCatalog,
  getSeriesInfo,
  type Episode,
  type SeriesSummary
} from '@renderer/api/vod-service'
import { tmdbIdOf, tmdbIndex, versionLabels } from '@renderer/api/tmdbMatch'
import { resolveVodCategory } from '@renderer/api/vodCategory'
import PageLayout from '@renderer/components/PageLayout'
import SegmentedControl from '@renderer/components/SegmentedControl'
import PosterGridPage from '@renderer/components/PosterGridPage'
import SeasonEpisodeList from '@renderer/components/vod/SeasonEpisodeList'
import VodDetail from '@renderer/components/vod/VodDetail'
import VodPlayer from '@renderer/components/vod/VodPlayer'
import { needsProxy } from '@renderer/lib/mediaProxy'
import { useActiveSource } from '@renderer/lib/sources'
import { isTmdbUsable, useTmdbStatus } from '@renderer/lib/tmdb'
import { isTmdbCategoryId } from '@renderer/lib/tmdbCategories'
import { progressKey, recordProgress, useWatchProgressMap } from '@renderer/lib/watchProgress'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

type LoaderResult = {
  series: SeriesSummary[]
  categoryId: string
  categoryName: string
  /** TMDB categories: weighted ratings for the grid's Rating sort. */
  ratings?: ReadonlyMap<SeriesSummary, number>
  unavailable?: boolean
  /** The whole library, for a `?open=` show that isn't (or is no longer) in
      this category. A function, so the router doesn't diff 30k titles. */
  findSeries: (id: number) => SeriesSummary | undefined
  /** Every library entry of the same show (same tmdb_id): Sub and Dub
      versions, typically. Just the show itself when it has no others. */
  versionsOf: (series: SeriesSummary) => readonly SeriesSummary[]
}
// `q` is the grid's filter; it rides along into the detail view so the
// category breadcrumb can restore it.
type SearchParams = { open?: number; q?: string }

const SERIES_INFO_STALE_MS = 30 * 60 * 1000

function SeriesDetail({
  summary,
  categoryId,
  categoryName,
  filterQuery,
  browseSearch,
  versions,
  onPickVersion
}: {
  summary: SeriesSummary
  categoryId: string
  categoryName: string
  filterQuery?: string
  browseSearch?: Record<string, unknown>
  versions: readonly SeriesSummary[]
  onPickVersion: (seriesId: number) => void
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
      <PageLayout
        body="fill"
        bodyClassName="px-6 md:px-7 lg:px-8 pb-6 md:pb-7 lg:pb-8"
        crumbs={[
          { label: 'Home', to: '/' },
          { label: 'Series', to: '/series', search: browseSearch },
          {
            label: categoryName,
            to: '/series/$categoryId',
            params: { categoryId },
            search: filterQuery ? { q: filterQuery } : undefined
          },
          { label: metadata.title },
          { label: playingEpisode.title }
        ]}
      >
        <div className="flex-1 min-h-0 w-full overflow-hidden rounded-2xl">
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
      </PageLayout>
    )
  }

  return (
    <PageLayout
      crumbs={[
        { label: 'Home', to: '/' },
        { label: 'Series', to: '/series', search: browseSearch },
        {
          label: categoryName,
          to: '/series/$categoryId',
          params: { categoryId },
          search: filterQuery ? { q: filterQuery } : undefined
        },
        { label: metadata.title }
      ]}
    >
      <VodDetail
        metadata={metadata}
        loading={isLoading}
        back={{ label: `Back to ${categoryName}`, onClick: () => router.history.back() }}
        actions={
          // One poster per show on the TMDB tab; the versions it stands for
          // (Sub / Dub) are picked here. Each is its own panel series, with
          // its own episodes and progress.
          versions.length > 1 && (
            <SegmentedControl
              label="Version"
              options={versions.map((v, i) => ({
                value: v.series_id,
                label: versionLabels(versions)[i]
              }))}
              value={summary.series_id}
              onChange={onPickVersion}
            />
          )
        }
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
          <p className="text-[13px] md:text-[14px] text-on-surface-variant motion-safe:animate-pulse">
            Loading episodes…
          </p>
        )}
      </VodDetail>
    </PageLayout>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const { series, categoryId, categoryName, ratings, unavailable, findSeries, versionsOf } =
    Route.useLoaderData()
  const { open, q } = Route.useSearch()
  const navigate = useNavigate({ from: '/series/$categoryId' })
  // The Series crumb returns to the tab this category belongs to.
  const tmdb = isTmdbUsable(useTmdbStatus())
  const browseSearch =
    tmdb && !isTmdbCategoryId(categoryId) ? { tab: 'provider' as const } : undefined

  const selected = useMemo(
    () =>
      open === undefined
        ? undefined
        : (series.find((s) => s.series_id === open) ?? findSeries(open)),
    [series, open, findSeries]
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
        browseSearch={browseSearch}
        versions={versionsOf(selected)}
        // Replace, not push: Back should leave the show, not step through
        // the versions tried.
        onPickVersion={(id) =>
          void navigate({ search: (prev) => ({ ...prev, open: id }), replace: true })
        }
      />
    )
  }

  return (
    <PosterGridPage
      crumbs={[
        { label: 'Home', to: '/' },
        { label: 'Series', to: '/series', search: browseSearch },
        { label: categoryName }
      ]}
      items={series.map((entry) => {
        const meta = fromSeriesSummary(entry)
        return {
          id: entry.series_id,
          title: meta.title,
          posterUrl: meta.posterUrl,
          year: meta.year,
          rating: ratings ? ratings.get(entry) : meta.rating
        }
      })}
      to="/series/$categoryId"
      categoryId={categoryId}
      kind="series"
      noun="series"
      emptyMessage={unavailable ? 'Couldn’t load this category from TMDB.' : undefined}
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
    // A TMDB id (`tmdb:genre:18`), genre id (`genre:drama`) or panel id.
    const catalog = await getSeriesCatalog()
    const category = await resolveVodCategory('series', params.categoryId, catalog)
    return {
      series: category.titles,
      categoryId: params.categoryId,
      categoryName: category.name,
      ratings: category.ratings,
      unavailable: category.unavailable,
      findSeries: (id) => catalog.titles.find((s) => s.series_id === id),
      versionsOf: (show) => {
        const id = tmdbIdOf(show)
        return (id !== undefined && tmdbIndex(catalog.titles).get(id)) || [show]
      }
    }
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant motion-safe:animate-pulse">
        Loading series…
      </p>
    </div>
  )
})

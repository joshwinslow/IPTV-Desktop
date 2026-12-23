import { fromVodInfo, fromVodStream } from '@renderer/api/titleMetadata'
import { getMovieCatalog, getMovieUrl, getVodInfo, type VodStream } from '@renderer/api/vod-service'
import { resolveVodCategory } from '@renderer/api/vodCategory'
import PageLayout from '@renderer/components/PageLayout'
import PosterGridPage from '@renderer/components/PosterGridPage'
import VodDetail from '@renderer/components/vod/VodDetail'
import VodPlayer from '@renderer/components/vod/VodPlayer'
import { formatClock } from '@renderer/lib/duration'
import { needsProxy } from '@renderer/lib/mediaProxy'
import { useActiveSource } from '@renderer/lib/sources'
import { isTmdbUsable, useTmdbStatus } from '@renderer/lib/tmdb'
import { isTmdbCategoryId } from '@renderer/lib/tmdbCategories'
import { progressKey, recordProgress, useWatchProgressMap } from '@renderer/lib/watchProgress'
import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Play, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'

type LoaderResult = {
  movies: VodStream[]
  categoryId: string
  categoryName: string
  /** TMDB categories: weighted ratings for the grid's Rating sort. */
  ratings?: ReadonlyMap<VodStream, number>
  unavailable?: boolean
  /** The whole library, for a `?open=` title that isn't (or is no longer) in
      this category. A function, so the router doesn't diff 100k titles. */
  findMovie: (id: number) => VodStream | undefined
}
// `q` is the grid's filter; it rides along into the detail view so the
// category breadcrumb can restore it.
type SearchParams = { open?: number; q?: string }

const VOD_INFO_STALE_MS = 30 * 60 * 1000

function MovieDetail({
  movie,
  categoryId,
  categoryName,
  filterQuery,
  browseSearch
}: {
  movie: VodStream
  categoryId: string
  categoryName: string
  filterQuery?: string
  browseSearch?: Record<string, unknown>
}): React.JSX.Element {
  const router = useRouter()
  // null = not playing; otherwise the second playback should start from.
  const [playback, setPlayback] = useState<{ startAt: number } | null>(null)
  const progressMap = useWatchProgressMap()
  const resume = progressMap.get(progressKey('movie', movie.stream_id))
  // Under ['source', id] like every other panel response, so a source switch
  // or credential edit never serves another source's title for the same id.
  const sourceId = useActiveSource()?.id

  const { data: info, isLoading } = useQuery({
    queryKey: ['source', sourceId, 'vod-info', movie.stream_id],
    queryFn: () => getVodInfo(movie.stream_id),
    staleTime: VOD_INFO_STALE_MS
  })

  // The list entry alone already carries a poster, title, year, and rating, so
  // the page renders immediately and fills in plot/cast when the detail call
  // lands — rather than blocking the whole view on it.
  const metadata = useMemo(
    () => (info ? fromVodInfo(info, movie) : fromVodStream(movie)),
    [info, movie]
  )

  const container = info?.movie_data?.container_extension ?? movie.container_extension
  const { data: streamUrl } = useQuery({
    queryKey: ['source', sourceId, 'vod-url', movie.stream_id, container],
    queryFn: () => getMovieUrl(movie.stream_id, container),
    staleTime: VOD_INFO_STALE_MS
  })

  // Play waits for the detail call, not just the URL: its ffprobe audio codec
  // is the only way to know an MP4 carries Dolby, and the player reads that
  // verdict once at mount — starting early would play such a title silently.
  // A failed detail call still unblocks Play (isLoading goes false).
  const canPlay = !!streamUrl && !isLoading

  if (playback && streamUrl) {
    return (
      <PageLayout
        body="fill"
        bodyClassName="px-6 md:px-7 lg:px-8 pb-6 md:pb-7 lg:pb-8"
        crumbs={[
          { label: 'Home', to: '/' },
          { label: 'Movies', to: '/movies', search: browseSearch },
          {
            label: categoryName,
            to: '/movies/$categoryId',
            params: { categoryId },
            search: filterQuery ? { q: filterQuery } : undefined
          },
          { label: metadata.title }
        ]}
      >
        <div className="flex-1 min-h-0 w-full overflow-hidden rounded-2xl">
          <VodPlayer
            src={streamUrl}
            title={metadata.title}
            durationSecs={metadata.runtimeSecs}
            startAtSecs={playback.startAt}
            initialUseProxy={needsProxy(container, info?.info?.audio?.codec_name)}
            onClose={() => setPlayback(null)}
            onProgress={(positionSecs, durationSecs) =>
              recordProgress({
                kind: 'movie',
                id: String(movie.stream_id),
                title: metadata.title,
                posterUrl: metadata.posterUrl,
                categoryId,
                positionSecs,
                durationSecs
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
        { label: 'Movies', to: '/movies', search: browseSearch },
        {
          label: categoryName,
          to: '/movies/$categoryId',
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
          <>
            <button
              onClick={() => setPlayback({ startAt: resume?.positionSecs ?? 0 })}
              disabled={!canPlay}
              className="inline-flex items-center gap-2 rounded-full bg-primary-fill px-5 py-2.5 md:px-6 md:py-3 text-[14px] md:text-[15px] lg:text-[16px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Play className="size-4 md:size-[18px] lg:size-5 fill-current" />
              {resume
                ? `Resume from ${formatClock(resume.positionSecs, resume.durationSecs)}`
                : 'Play'}
            </button>
            {/* Only worth showing when Play means "resume" — otherwise it
                  would just be a second button doing the same thing. */}
            {resume && (
              <button
                onClick={() => setPlayback({ startAt: 0 })}
                disabled={!canPlay}
                className="inline-flex items-center gap-2 rounded-full glass-panel px-4 py-2.5 md:px-5 md:py-3 text-[13px] md:text-[14px] lg:text-[15px] font-semibold text-on-surface-variant transition-colors hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="size-4 md:size-[17px]" />
                Start over
              </button>
            )}
          </>
        }
      />
    </PageLayout>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const { movies, categoryId, categoryName, ratings, unavailable, findMovie } =
    Route.useLoaderData()
  const { open, q } = Route.useSearch()
  const navigate = useNavigate({ from: '/movies/$categoryId' })
  const progressMap = useWatchProgressMap()
  // The Movies crumb returns to the tab this category belongs to.
  const tmdb = isTmdbUsable(useTmdbStatus())
  const browseSearch =
    tmdb && !isTmdbCategoryId(categoryId) ? { tab: 'provider' as const } : undefined

  const selected = useMemo(
    () =>
      open === undefined
        ? undefined
        : (movies.find((m) => m.stream_id === open) ?? findMovie(open)),
    [movies, open, findMovie]
  )

  const items = useMemo(
    () =>
      movies.map((movie) => {
        const meta = fromVodStream(movie)
        const progress = progressMap.get(progressKey('movie', movie.stream_id))
        return {
          id: movie.stream_id,
          title: meta.title,
          posterUrl: meta.posterUrl,
          year: meta.year,
          rating: ratings ? ratings.get(movie) : meta.rating,
          progressPct:
            progress && progress.durationSecs > 0
              ? Math.min(100, (progress.positionSecs / progress.durationSecs) * 100)
              : undefined
        }
      }),
    [movies, progressMap, ratings]
  )

  if (selected) {
    // Keyed by title: without it, moving from one movie's detail page to
    // another (a `?open=` change, same component position) would keep the
    // previous one's local state — and a `playback` still set would start the
    // new movie playing unasked.
    return (
      <MovieDetail
        key={selected.stream_id}
        movie={selected}
        categoryId={categoryId}
        categoryName={categoryName}
        filterQuery={q}
        browseSearch={browseSearch}
      />
    )
  }

  return (
    <PosterGridPage
      crumbs={[
        { label: 'Home', to: '/' },
        { label: 'Movies', to: '/movies', search: browseSearch },
        { label: categoryName }
      ]}
      items={items}
      to="/movies/$categoryId"
      categoryId={categoryId}
      kind="movie"
      noun="movies"
      emptyMessage={unavailable ? 'Couldn’t load this category from TMDB.' : undefined}
      query={q ?? ''}
      onQueryChange={(next) => void navigate({ search: { q: next || undefined }, replace: true })}
    />
  )
}

export const Route = createFileRoute('/movies/$categoryId')({
  component: RouteComponent,
  // Matches the library's LONG_TTL_MS cache, which this route reads from.
  staleTime: 30 * 60 * 1000,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    open: search.open === undefined ? undefined : Number(search.open as string | number),
    q: typeof search.q === 'string' && search.q ? search.q : undefined
  }),
  loader: async ({ params }): Promise<LoaderResult> => {
    // A TMDB id (`tmdb:genre:18`), genre id (`genre:drama`) or panel id.
    const catalog = await getMovieCatalog()
    const category = await resolveVodCategory('movie', params.categoryId, catalog)
    return {
      movies: category.titles,
      categoryId: params.categoryId,
      categoryName: category.name,
      ratings: category.ratings,
      unavailable: category.unavailable,
      findMovie: (id) => catalog.titles.find((m) => m.stream_id === id)
    }
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant motion-safe:animate-pulse">
        Loading movies…
      </p>
    </div>
  )
})

import { fromVodStream } from '@renderer/api/titleMetadata'
import {
  getVodCategories,
  getVodStreamsByCategory,
  type VodStream
} from '@renderer/api/vod-service'
import { type Category } from '@renderer/api/xtream-service'
import { type RowItem } from '@renderer/components/vod/PosterRow'
import VodBrowsePage, { VodBrowseSkeleton } from '@renderer/components/vod/VodBrowsePage'
import { sampleRow } from '@renderer/lib/vodRows'
import { progressKey, useWatchProgress, useWatchProgressMap } from '@renderer/lib/watchProgress'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo } from 'react'

type LoaderResult = {
  categories: Category[]
  byCategory: ReadonlyMap<string, VodStream[]>
}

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
  const { categories, byCategory } = Route.useLoaderData()
  const watchProgress = useWatchProgress()
  const progressMap = useWatchProgressMap()

  // Sampled once per library fetch — the expensive part (normalizing and
  // sorting every title) doesn't depend on watch progress.
  const { samples, totals, byId } = useMemo(() => {
    const samples = new Map<string, RowItem[]>()
    const totals = new Map<string, number>()
    const byId = new Map<number, VodStream>()
    for (const [id, movies] of byCategory) {
      samples.set(
        id,
        sampleRow(movies, (m) => toItem(m, id))
      )
      totals.set(id, movies.length)
      for (const movie of movies) byId.set(movie.stream_id, movie)
    }
    return { samples, totals, byId }
  }, [byCategory])

  // Cheap second pass: resume bars on the ~20 posters per row only.
  const rows = useMemo(() => {
    const withProgress = new Map<string, RowItem[]>()
    for (const [id, items] of samples) {
      withProgress.set(
        id,
        items.map((item) => {
          const progress = progressMap.get(progressKey('movie', item.id))
          return progress && progress.durationSecs > 0
            ? { ...item, progressPct: (progress.positionSecs / progress.durationSecs) * 100 }
            : item
        })
      )
    }
    return withProgress
  }, [samples, progressMap])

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

  return (
    <VodBrowsePage
      kind="movie"
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Movies' }]}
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
  staleTime: 5 * 60 * 1000,
  loader: async (): Promise<LoaderResult> => {
    const [categories, byCategory] = await Promise.all([
      getVodCategories(),
      getVodStreamsByCategory()
    ])
    return { categories, byCategory }
  },
  pendingComponent: () => <VodBrowseSkeleton label="Loading movies" />
})

import { fromSeriesSummary } from '@renderer/api/titleMetadata'
import {
  getSeriesByCategory,
  getSeriesCategories,
  type SeriesSummary
} from '@renderer/api/vod-service'
import { type Category } from '@renderer/api/xtream-service'
import { type RowItem } from '@renderer/components/vod/PosterRow'
import VodBrowsePage, { VodBrowseSkeleton } from '@renderer/components/vod/VodBrowsePage'
import { sampleRow } from '@renderer/lib/vodRows'
import { useWatchProgress } from '@renderer/lib/watchProgress'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo } from 'react'

type LoaderResult = {
  categories: Category[]
  byCategory: ReadonlyMap<string, SeriesSummary[]>
}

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
  const { categories, byCategory } = Route.useLoaderData()
  const watchProgress = useWatchProgress()

  const { rows, totals, byId } = useMemo(() => {
    const rows = new Map<string, RowItem[]>()
    const totals = new Map<string, number>()
    const byId = new Map<number, SeriesSummary>()
    for (const [id, list] of byCategory) {
      rows.set(
        id,
        sampleRow(list, (s) => toItem(s, id))
      )
      totals.set(id, list.length)
      for (const series of list) byId.set(series.series_id, series)
    }
    return { rows, totals, byId }
  }, [byCategory])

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

  return (
    <VodBrowsePage
      kind="series"
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Series' }]}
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
  staleTime: 5 * 60 * 1000,
  loader: async (): Promise<LoaderResult> => {
    const [categories, byCategory] = await Promise.all([
      getSeriesCategories(),
      getSeriesByCategory()
    ])
    return { categories, byCategory }
  },
  pendingComponent: () => <VodBrowseSkeleton label="Loading series" />
})

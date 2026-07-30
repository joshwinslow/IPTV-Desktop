import { getStreamsByCategory, NoCredentialsError, type Stream } from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import EpgOptions from '@renderer/components/guide/EpgOptions'
import NoCredentials from '@renderer/components/NoCredentials'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { getFavoriteStreams, useFavoriteStreamIds } from '@renderer/lib/favorites'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Star } from 'lucide-react'

type LoaderResult = { streams: Stream[] } | { noCredentials: true }

function NoFavorites(): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center flex-1 gap-4 p-12 text-center">
      <Star className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
      <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold text-foreground">
        No favorites yet
      </h2>
      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
        Right-click a channel in the guide and choose “Add to Favorites” to see it here.
      </p>
      <Link
        to="/categories"
        className="mt-2 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
      >
        Browse Live TV
      </Link>
    </div>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  // Filter the loader's streams by live membership (like /lists/$listId) so
  // unfavoriting a channel from this page drops its row immediately instead
  // of waiting for the loader to re-run on the next visit.
  const favoriteIds = useFavoriteStreamIds()

  if ('noCredentials' in data) return <NoCredentials />

  const streams = data.streams.filter((s) => favoriteIds.has(s.stream_id))

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Favorites' }, { label: 'Channels' }]}
        actions={streams.length > 0 ? <EpgOptions /> : undefined}
      />

      {streams.length === 0 ? (
        <NoFavorites />
      ) : (
        <div className="flex-1 min-h-0">
          <PlayerGuideSplit streams={streams} />
        </div>
      )}
    </div>
  )
}

export const Route = createFileRoute('/favorites/')({
  component: RouteComponent,
  // No staleTime here (unlike the category routes): the loader must re-run on
  // every navigation so favorites toggled since the last visit show up.
  // Repeat visits stay cheap because getStreamsByCategory serves from its
  // in-memory cache instead of re-hitting the slow, request-capped panel.
  loader: async (): Promise<LoaderResult> => {
    const favorites = getFavoriteStreams()
    if (favorites.length === 0) return { streams: [] }

    try {
      const categoryIds = [...new Set(favorites.map((f) => f.categoryId))]

      // The panel 503s past ~12 concurrent requests, so fetch the category
      // stream lists in small batches rather than all at once.
      const byCategory: Stream[][] = []
      for (let i = 0; i < categoryIds.length; i += 8) {
        byCategory.push(
          ...(await Promise.all(categoryIds.slice(i, i + 8).map(getStreamsByCategory)))
        )
      }

      // Keep the order the channels were favorited in (same as the Home grid).
      // A stream can be listed under more than one fetched category, so dedupe
      // by stream_id; favorites no longer present on the panel drop out here.
      const order = new Map(favorites.map((f, i) => [f.streamId, i]))
      const seen = new Set<number>()
      const streams = byCategory
        .flat()
        .filter((s) => {
          if (!order.has(s.stream_id) || seen.has(s.stream_id)) return false
          seen.add(s.stream_id)
          return true
        })
        .sort((a, b) => order.get(a.stream_id)! - order.get(b.stream_id)!)

      return { streams }
    } catch (err) {
      if (err instanceof NoCredentialsError) return { noCredentials: true }
      throw err
    }
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading favorites…</p>
    </div>
  )
})

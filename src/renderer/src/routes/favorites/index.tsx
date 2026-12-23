import { resolveSavedStreams, type Stream } from '@renderer/api/xtream-service'
import PageLayout from '@renderer/components/PageLayout'
import EmptyState from '@renderer/components/EmptyState'
import EpgOptions from '@renderer/components/guide/EpgOptions'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { getFavoriteStreams, useFavoriteStreamIds } from '@renderer/lib/favorites'
import { createFileRoute } from '@tanstack/react-router'
import { Star } from 'lucide-react'
import { useMemo } from 'react'

const RouteComponent = (): React.JSX.Element => {
  const allStreams = Route.useLoaderData()
  const { openStream } = Route.useSearch()
  // Filter the loader's streams by live membership (like /lists/$listId) so
  // unfavoriting a channel from this page drops its row immediately instead
  // of waiting for the loader to re-run on the next visit.
  const favoriteIds = useFavoriteStreamIds()

  const streams = useMemo(
    () => allStreams.filter((s) => favoriteIds.has(s.stream_id)),
    [allStreams, favoriteIds]
  )

  return (
    <PageLayout
      body="fill"
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Favorites' }, { label: 'Channels' }]}
      actions={streams.length > 0 ? <EpgOptions /> : undefined}
    >
      {streams.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No favorites yet"
          body="Click the star beside a channel in the guide, or right-click it and choose “Add to Favorites”, to see it here."
          cta={{ to: '/categories', label: 'Browse Live TV' }}
        />
      ) : (
        <div className="flex-1 min-h-0">
          <PlayerGuideSplit streams={streams} initialStreamId={openStream ?? null} />
        </div>
      )}
    </PageLayout>
  )
}

export const Route = createFileRoute('/favorites/')({
  component: RouteComponent,
  // Lets the Home page open a favorite straight into the favorites guide.
  validateSearch: (search: Record<string, unknown>): { openStream?: number } => ({
    openStream:
      search.openStream === undefined ? undefined : Number(search.openStream as string | number)
  }),
  // Re-runs on every navigation so favorites toggled since the last visit
  // show up; repeat visits stay cheap because the category stream lists come
  // from the query cache instead of re-hitting the slow, request-capped panel.
  // Kept in the order the channels were favorited (same as the Home grid).
  loader: (): Promise<Stream[]> => resolveSavedStreams(getFavoriteStreams()),
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant motion-safe:animate-pulse">
        Loading favorites…
      </p>
    </div>
  )
})

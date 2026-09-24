import { resolveSavedStreams, type Stream } from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import EmptyState from '@renderer/components/EmptyState'
import EpgOptions from '@renderer/components/guide/EpgOptions'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { getChannelLists, useChannelLists } from '@renderer/lib/channelLists'
import { createFileRoute } from '@tanstack/react-router'
import { ListVideo } from 'lucide-react'
import { useMemo } from 'react'

const RouteComponent = (): React.JSX.Element => {
  const allStreams = Route.useLoaderData()
  const { listId } = Route.useParams()
  // Read the list from the live store (not the loader) so renames update the
  // breadcrumb and "Remove from <list>" drops the row without re-navigating.
  const list = useChannelLists().find((l) => l.id === listId)

  const memberIds = useMemo(() => new Set(list?.channels.map((c) => c.streamId)), [list])
  const streams = useMemo(
    () => allStreams.filter((s) => memberIds.has(s.stream_id)),
    [allStreams, memberIds]
  )

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={[
          { label: 'Home', to: '/' },
          { label: 'Channel Lists' },
          { label: list?.name ?? 'Not found' }
        ]}
        actions={list && streams.length > 0 ? <EpgOptions /> : undefined}
      />

      {!list ? (
        <EmptyState
          icon={ListVideo}
          title="Channel list not found"
          body="This channel list no longer exists."
          cta={{ to: '/', label: 'Back to Home' }}
        />
      ) : streams.length === 0 ? (
        <EmptyState
          icon={ListVideo}
          title={`“${list.name}” is empty`}
          body="Right-click a channel in the guide and choose “Add to Channel List” to see it here."
          cta={{ to: '/categories', label: 'Browse Live TV' }}
        />
      ) : (
        <div className="flex-1 min-h-0">
          <PlayerGuideSplit streams={streams} channelList={{ id: list.id, name: list.name }} />
        </div>
      )}
    </div>
  )
}

export const Route = createFileRoute('/lists/$listId')({
  component: RouteComponent,
  // Re-runs on every navigation (like /favorites) so channels added since the
  // last visit show up; repeat visits are served from the query cache. Kept
  // in the order the channels were added.
  loader: ({ params }): Promise<Stream[]> =>
    resolveSavedStreams(getChannelLists().find((l) => l.id === params.listId)?.channels ?? []),
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading channel list…</p>
    </div>
  )
})

import { getStreamsByCategory, NoCredentialsError, type Stream } from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import NoCredentials from '@renderer/components/NoCredentials'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { getChannelLists, useChannelLists, type ChannelList } from '@renderer/lib/channelLists'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ListVideo } from 'lucide-react'

type LoaderResult = { streams: Stream[] } | { noCredentials: true }

function EmptyList({ list }: { list: ChannelList }): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center flex-1 gap-4 p-12 text-center">
      <ListVideo className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
      <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold text-foreground">
        “{list.name}” is empty
      </h2>
      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
        Right-click a channel in the guide and choose “Add to Channel List” to see it here.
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

function ListNotFound(): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center flex-1 gap-4 p-12 text-center">
      <ListVideo className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
      <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold text-foreground">
        Channel list not found
      </h2>
      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
        This channel list no longer exists.
      </p>
      <Link
        to="/"
        className="mt-2 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
      >
        Back to Home
      </Link>
    </div>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const { listId } = Route.useParams()
  // Read the list from the live store (not the loader) so renames update the
  // breadcrumb and "Remove from <list>" drops the row without re-navigating.
  const list = useChannelLists().find((l) => l.id === listId)

  if ('noCredentials' in data) return <NoCredentials />

  const memberIds = new Set(list?.channels.map((c) => c.streamId))
  const streams = data.streams.filter((s) => memberIds.has(s.stream_id))

  return (
    <div className="h-full flex flex-col">
      {/* Breadcrumb */}
      <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pt-4 mb-4 flex-shrink-0">
        <BreadCrumbs
          crumbs={[
            { label: 'Home', to: '/' },
            { label: 'Channel Lists' },
            { label: list?.name ?? 'Not found' }
          ]}
        />
      </div>

      {!list ? (
        <ListNotFound />
      ) : streams.length === 0 ? (
        <EmptyList list={list} />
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
  // No staleTime (like /favorites): the loader must re-run on every
  // navigation so channels added since the last visit show up. Repeat visits
  // stay cheap because getStreamsByCategory serves from its in-memory cache.
  loader: async ({ params }): Promise<LoaderResult> => {
    const list = getChannelLists().find((l) => l.id === params.listId)
    if (!list || list.channels.length === 0) return { streams: [] }

    try {
      const categoryIds = [...new Set(list.channels.map((c) => c.categoryId))]

      // The panel 503s past ~12 concurrent requests, so fetch the category
      // stream lists in small batches rather than all at once.
      const byCategory: Stream[][] = []
      for (let i = 0; i < categoryIds.length; i += 8) {
        byCategory.push(
          ...(await Promise.all(categoryIds.slice(i, i + 8).map(getStreamsByCategory)))
        )
      }

      // Keep the order the channels were added in. A stream can be listed
      // under more than one fetched category, so dedupe by stream_id;
      // channels no longer present on the panel drop out here.
      const order = new Map(list.channels.map((c, i) => [c.streamId, i]))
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
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading channel list…</p>
    </div>
  )
})

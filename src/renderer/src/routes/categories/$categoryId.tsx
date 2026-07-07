import {
  getAllCategories,
  getStreamsByCategory,
  NoCredentialsError,
  type Stream
} from '@renderer/api/xtream-service'
import Guide from '@renderer/components/guide/Guide'
import StreamPlayer from '@renderer/components/StreamPlayer'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Tv } from 'lucide-react'

type LoaderResult =
  | { streams: Stream[]; categoryId: string; categoryName: string }
  | { noCredentials: true }

function NoCredentials(): React.JSX.Element {
  const router = useRouter()
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-12 text-center">
      <Tv size={48} className="text-muted-foreground" />
      <h2 className="text-[24px] font-semibold text-foreground">No source configured</h2>
      <p className="text-[14px] text-on-surface-variant max-w-sm">
        Add your IPTV server URL and credentials to start browsing channels.
      </p>
      <button
        onClick={() => router.navigate({ to: '/settings' })}
        className="mt-2 px-6 py-2.5 bg-primary text-primary-foreground rounded text-[14px] font-semibold hover:opacity-90 transition-opacity"
      >
        Go to Settings
      </button>
    </div>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const [selectedStream, setSelectedStream] = useState<number | null>(null)

  if ('noCredentials' in data) return <NoCredentials />

  const { streams, categoryName } = data

  return (
    <div className="h-full">
      <Guide streams={streams} categoryName={categoryName} setStream={setSelectedStream} />
      {selectedStream !== null && (
        <StreamPlayer
          streamId={selectedStream}
          streamName={streams.find((s) => s.stream_id === selectedStream)?.name}
          onClose={() => setSelectedStream(null)}
        />
      )}
    </div>
  )
}

export const Route = createFileRoute('/categories/$categoryId')({
  component: RouteComponent,
  loader: async ({ params }): Promise<LoaderResult> => {
    try {
      const [streams, categories] = await Promise.all([
        getStreamsByCategory(params.categoryId),
        getAllCategories()
      ])
      const categoryName =
        categories.find((c) => c.category_id === params.categoryId)?.category_name ??
        params.categoryId
      return { streams, categoryId: params.categoryId, categoryName }
    } catch (err) {
      if (err instanceof NoCredentialsError) return { noCredentials: true }
      throw err
    }
  }
})

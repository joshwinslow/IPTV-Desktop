import {
  getAllCategories,
  getStreamsByCategory,
  NoCredentialsError,
  type Stream
} from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { createFileRoute, useRouter } from '@tanstack/react-router'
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
        className="mt-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-full text-[14px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
      >
        Go to Settings
      </button>
    </div>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const { openStream } = Route.useSearch()

  if ('noCredentials' in data) return <NoCredentials />

  const { streams, categoryName } = data

  return (
    <div className="h-full flex flex-col">
      {/* Breadcrumb */}
      <div className="px-8 pt-4 mb-4 flex-shrink-0">
        <BreadCrumbs
          crumbs={[
            { label: 'Home', to: '/' },
            { label: 'Live TV', to: '/categories' },
            { label: categoryName }
          ]}
        />
      </div>

      <div className="flex-1 min-h-0">
        <PlayerGuideSplit streams={streams} initialStreamId={openStream ?? null} />
      </div>
    </div>
  )
}

type SearchParams = { openStream?: number }

export const Route = createFileRoute('/categories/$categoryId')({
  component: RouteComponent,
  // Serve the cached loader result on re-navigation instead of re-hitting the
  // slow, request-capped panel (router default is staleTime: 0).
  staleTime: 5 * 60 * 1000,
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    openStream:
      search.openStream === undefined ? undefined : Number(search.openStream as string | number)
  }),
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

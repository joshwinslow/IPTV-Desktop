import {
  getAllCategories,
  getStreamsByCategory,
  NoCredentialsError,
  type Stream
} from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import NoCredentials from '@renderer/components/NoCredentials'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { createFileRoute } from '@tanstack/react-router'

type LoaderResult =
  | { streams: Stream[]; categoryId: string; categoryName: string }
  | { noCredentials: true }

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const { openStream } = Route.useSearch()

  if ('noCredentials' in data) return <NoCredentials />

  const { streams, categoryName } = data

  return (
    <div className="h-full flex flex-col">
      {/* Breadcrumb */}
      <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pt-4 mb-4 flex-shrink-0">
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

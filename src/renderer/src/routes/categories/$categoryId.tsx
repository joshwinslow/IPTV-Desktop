import { getAllCategories, getStreamsByCategory, type Stream } from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import EpgOptions from '@renderer/components/guide/EpgOptions'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { createFileRoute } from '@tanstack/react-router'

type LoaderResult = { streams: Stream[]; categoryId: string; categoryName: string }

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const { openStream } = Route.useSearch()

  const { streams, categoryName } = data

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={[
          { label: 'Home', to: '/' },
          { label: 'Live TV', to: '/categories' },
          { label: categoryName }
        ]}
        actions={<EpgOptions />}
      />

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
    const [streams, categories] = await Promise.all([
      getStreamsByCategory(params.categoryId),
      getAllCategories()
    ])
    const categoryName =
      categories.find((c) => c.category_id === params.categoryId)?.category_name ??
      params.categoryId
    return { streams, categoryId: params.categoryId, categoryName }
  }
})

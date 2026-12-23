import { getAllCategories, getStreamsByCategory, type Stream } from '@renderer/api/xtream-service'
import PageLayout from '@renderer/components/PageLayout'
import EpgOptions from '@renderer/components/guide/EpgOptions'
import PlayerGuideSplit from '@renderer/components/PlayerGuideSplit'
import { createFileRoute } from '@tanstack/react-router'

type LoaderResult = { streams: Stream[]; categoryId: string; categoryName: string }

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const { openStream, q } = Route.useSearch()

  const { streams, categoryName } = data

  return (
    <PageLayout
      body="fill"
      crumbs={[
        { label: 'Home', to: '/' },
        { label: 'Live TV', to: '/categories', search: q ? { q } : undefined },
        { label: categoryName }
      ]}
      actions={<EpgOptions />}
    >
      <div className="flex-1 min-h-0">
        <PlayerGuideSplit streams={streams} initialStreamId={openStream ?? null} />
      </div>
    </PageLayout>
  )
}

// `q` is the Live TV grid's filter, carried only so the breadcrumb can restore it.
type SearchParams = { openStream?: number; q?: string }

export const Route = createFileRoute('/categories/$categoryId')({
  component: RouteComponent,
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant motion-safe:animate-pulse">
        Loading channels…
      </p>
    </div>
  ),
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    openStream:
      search.openStream === undefined ? undefined : Number(search.openStream as string | number),
    q: typeof search.q === 'string' && search.q ? search.q : undefined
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

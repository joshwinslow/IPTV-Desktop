import { getSeriesCategories } from '@renderer/api/vod-service'
import { type Category } from '@renderer/api/xtream-service'
import CategoryGridPage from '@renderer/components/CategoryGridPage'
import { createFileRoute } from '@tanstack/react-router'
import { Clapperboard } from 'lucide-react'

const RouteComponent = (): React.JSX.Element => (
  <CategoryGridPage
    crumbs={[{ label: 'Home', to: '/' }, { label: 'Series' }]}
    heading="Series"
    description="Browse the on-demand TV series library, organised by genre."
    categories={Route.useLoaderData()}
    to="/series/$categoryId"
    fallbackIcon={Clapperboard}
  />
)

export const Route = createFileRoute('/series/')({
  component: RouteComponent,
  staleTime: 5 * 60 * 1000,
  loader: async (): Promise<Category[]> => getSeriesCategories(),
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">
        Loading series categories…
      </p>
    </div>
  )
})

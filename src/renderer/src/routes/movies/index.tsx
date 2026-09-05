import { getVodCategories } from '@renderer/api/vod-service'
import { type Category } from '@renderer/api/xtream-service'
import CategoryGridPage from '@renderer/components/CategoryGridPage'
import { createFileRoute } from '@tanstack/react-router'
import { Film } from 'lucide-react'

const RouteComponent = (): React.JSX.Element => (
  <CategoryGridPage
    crumbs={[{ label: 'Home', to: '/' }, { label: 'Movies' }]}
    heading="Movies"
    description="Browse the on-demand movie library, organised by genre."
    categories={Route.useLoaderData()}
    to="/movies/$categoryId"
    fallbackIcon={Film}
  />
)

export const Route = createFileRoute('/movies/')({
  component: RouteComponent,
  staleTime: 5 * 60 * 1000,
  loader: async (): Promise<Category[]> => getVodCategories(),
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading movie categories…</p>
    </div>
  )
})

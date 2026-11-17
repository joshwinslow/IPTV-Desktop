import { getAllCategories, type Category } from '@renderer/api/xtream-service'
import CategoryGridPage from '@renderer/components/CategoryGridPage'
import { createFileRoute } from '@tanstack/react-router'
import { Tv } from 'lucide-react'

const RouteComponent = (): React.JSX.Element => (
  <CategoryGridPage
    crumbs={[{ label: 'Home', to: '/' }, { label: 'Live TV' }]}
    heading="Live TV"
    description="Browse our collection of live broadcast channels organised by genre for quick discovery."
    categories={Route.useLoaderData()}
    to="/categories/$categoryId"
    fallbackIcon={Tv}
    favorites
  />
)

export const Route = createFileRoute('/categories/')({
  component: RouteComponent,
  loader: async (): Promise<Category[]> => getAllCategories(),
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading categories…</p>
    </div>
  )
})

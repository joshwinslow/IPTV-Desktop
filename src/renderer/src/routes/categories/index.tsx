import { getAllCategories, type Category } from '@renderer/api/xtream-service'
import CategoryGridPage from '@renderer/components/CategoryGridPage'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Tv } from 'lucide-react'

const RouteComponent = (): React.JSX.Element => {
  const { q } = Route.useSearch()
  const navigate = useNavigate({ from: '/categories/' })
  return (
    <CategoryGridPage
      // Filter lives in the URL so the "Live TV" breadcrumb and back button
      // restore it. `replace` keeps typing from stacking history entries.
      query={q ?? ''}
      onQueryChange={(next) => void navigate({ search: { q: next || undefined }, replace: true })}
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Live TV' }]}
      heading="Live TV"
      description="Browse our collection of live broadcast channels organised by genre for quick discovery."
      categories={Route.useLoaderData()}
      to="/categories/$categoryId"
      fallbackIcon={Tv}
      favorites
    />
  )
}

export const Route = createFileRoute('/categories/')({
  component: RouteComponent,
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === 'string' && search.q ? search.q : undefined
  }),
  loader: async (): Promise<Category[]> => getAllCategories(),
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant motion-safe:animate-pulse">
        Loading categories…
      </p>
    </div>
  )
})

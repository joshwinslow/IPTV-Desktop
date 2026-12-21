import PageLayout from '@renderer/components/PageLayout'
import CategoryCard from '@renderer/components/CategoryCard'
import EmptyState from '@renderer/components/EmptyState'
import { useFavoriteCategories } from '@renderer/lib/categoryFavorites'
import { cardGridClass } from '@renderer/lib/uiClasses'
import { createFileRoute } from '@tanstack/react-router'
import { Star } from 'lucide-react'

const RouteComponent = (): React.JSX.Element => {
  const favoriteCategories = useFavoriteCategories()

  return (
    <PageLayout
      body={favoriteCategories.length === 0 ? 'fill' : 'scroll'}
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Favorites' }, { label: 'Categories' }]}
    >
      {favoriteCategories.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No favorite categories yet"
          body="Right-click a category and choose “Add to Favorites” to see it here."
          cta={{ to: '/categories', label: 'Browse Categories' }}
        />
      ) : (
        <div className={cardGridClass}>
          {favoriteCategories.map((favorite) => (
            <CategoryCard
              key={favorite.categoryId}
              favorited
              category={{
                category_id: favorite.categoryId,
                category_name: favorite.categoryName
              }}
            />
          ))}
        </div>
      )}
    </PageLayout>
  )
}

export const Route = createFileRoute('/favorites/categories')({
  component: RouteComponent
})

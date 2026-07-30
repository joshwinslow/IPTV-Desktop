import BreadCrumbs from '@renderer/components/BreadCrumbs'
import CategoryCard from '@renderer/components/CategoryCard'
import { useFavoriteCategories } from '@renderer/lib/categoryFavorites'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Star } from 'lucide-react'

function NoCategoryFavorites(): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center flex-1 gap-4 p-12 text-center">
      <Star className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
      <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold text-foreground">
        No favorite categories yet
      </h2>
      <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
        Right-click a category and choose “Add to Favorites” to see it here.
      </p>
      <Link
        to="/categories"
        className="mt-2 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
      >
        Browse Categories
      </Link>
    </div>
  )
}

const RouteComponent = (): React.JSX.Element => {
  const favoriteCategories = useFavoriteCategories()

  return (
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Favorites' }, { label: 'Categories' }]}
      />

      {favoriteCategories.length === 0 ? (
        <NoCategoryFavorites />
      ) : (
        <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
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
        </div>
      )}
    </div>
  )
}

export const Route = createFileRoute('/favorites/categories')({
  component: RouteComponent
})

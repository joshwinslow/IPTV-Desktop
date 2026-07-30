import { getAllCategories, NoCredentialsError, type Category } from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import CategoryCard from '@renderer/components/CategoryCard'
import FilterInput from '@renderer/components/FilterInput'
import NoCredentials from '@renderer/components/NoCredentials'
import SortDropdown, { type SortOption } from '@renderer/components/SortDropdown'
import { useFavoriteCategoryIds } from '@renderer/lib/categoryFavorites'
import {
  setCategorySortMode,
  sortCategories,
  useCategorySortMode,
  type CategorySortMode
} from '@renderer/lib/categorySort'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

// ─── Sort menu ────────────────────────────────────────────────────────────
// Mirrors EpgOptions' sort dropdown (guideSort.ts), but categories have no
// channel-number equivalent, so the default/first option is alphabetical
// rather than "number".

const SORT_OPTIONS: SortOption<CategorySortMode>[] = [
  { value: 'alphabetical', label: 'A–Z' },
  { value: 'favorites', label: 'Favorites First' }
]

function CategorySortMenu(): React.JSX.Element {
  const sortMode = useCategorySortMode()

  return (
    <div className="flex items-center px-1 py-1 rounded-full glass-panel">
      <SortDropdown
        ariaLabel="Sort categories"
        menuLabel="Sort categories by"
        value={sortMode}
        options={SORT_OPTIONS}
        onChange={setCategorySortMode}
      />
    </div>
  )
}

// ─── Route ───────────────────────────────────────────────────────────────────

type LoaderResult = { categories: Category[] } | { noCredentials: true }

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()
  const [query, setQuery] = useState('')
  const favoriteCategoryIds = useFavoriteCategoryIds()
  const sortMode = useCategorySortMode()

  const categories = useMemo(() => ('noCredentials' in data ? [] : data.categories), [data])

  const filteredCategories = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    if (!trimmed) return categories
    return categories.filter((cat) => cat.category_name.toLowerCase().includes(trimmed))
  }, [categories, query])

  const sortedCategories = useMemo(
    () => sortCategories(filteredCategories, sortMode, favoriteCategoryIds),
    [filteredCategories, sortMode, favoriteCategoryIds]
  )

  if ('noCredentials' in data) return <NoCredentials />

  return (
    <div>
      <BreadCrumbs
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Categories' }]}
        actions={
          <div className="flex items-center gap-2">
            <FilterInput value={query} onChange={setQuery} placeholder="Search" />
            <CategorySortMenu />
          </div>
        }
      />

      <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8">
        <div className="mb-8">
          <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold leading-8 tracking-tight text-foreground mb-2">
            Categories
          </h2>
          <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-2xl">
            Browse our collection of live broadcast channels organised by genre for quick discovery.
          </p>
        </div>

        {sortedCategories.length === 0 ? (
          <p className="text-[13px] md:text-[14px] text-on-surface-variant">
            No categories match “{query.trim()}”.
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
            {sortedCategories.map((cat) => (
              <CategoryCard
                key={cat.category_id}
                category={cat}
                favorited={favoriteCategoryIds.has(cat.category_id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export const Route = createFileRoute('/categories/')({
  component: RouteComponent,
  // Serve the cached loader result on re-navigation instead of re-hitting the
  // slow, request-capped panel (router default is staleTime: 0).
  staleTime: 5 * 60 * 1000,
  loader: async (): Promise<LoaderResult> => {
    try {
      const categories = await getAllCategories()
      return { categories }
    } catch (err) {
      if (err instanceof NoCredentialsError) return { noCredentials: true }
      throw err
    }
  },
  pendingComponent: () => (
    <div className="flex items-center justify-center h-full p-12">
      <p className="text-[14px] text-on-surface-variant animate-pulse">Loading categories…</p>
    </div>
  )
})

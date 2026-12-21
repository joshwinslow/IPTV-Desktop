import { type Category } from '@renderer/api/xtream-service'
import BreadCrumbs, { type Crumb } from '@renderer/components/BreadCrumbs'
import CategoryCard, { type CategoryRoute } from '@renderer/components/CategoryCard'
import FilterInput from '@renderer/components/FilterInput'
import SortDropdown, { type SortOption } from '@renderer/components/SortDropdown'
import { useFavoriteCategoryIds } from '@renderer/lib/categoryFavorites'
import {
  setCategorySortMode,
  sortCategories,
  useCategorySortMode,
  type CategorySortMode
} from '@renderer/lib/categorySort'
import { cardGridClass, pageBodyPaddingClass } from '@renderer/lib/uiClasses'
import { useEffect, useMemo, useRef } from 'react'
import { type LucideIcon } from 'lucide-react'

// The shared shell behind all three category grids (Live TV, Movies, Series).
// They differ only in their crumbs, copy, link target, and whether favorites
// apply — the filter box, scroll container, snap-to-top behavior, and grid
// breakpoints are identical, so they live here once.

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

type Props = {
  crumbs: Crumb[]
  heading: string
  description: string
  categories: Category[]
  to: CategoryRoute
  fallbackIcon: LucideIcon
  /**
   * Live TV only. Category favorites are keyed by bare `category_id`, which
   * repeats across the panel's live/VOD/series namespaces — see CategoryCard.
   * When false, the star affordance and the sort dropdown (whose only non-
   * default mode is "Favorites First") both come off.
   */
  favorites?: boolean
  /** The filter text. Owned by the route (a `?q=` search param) so it survives navigation. */
  query: string
  onQueryChange: (query: string) => void
}

export default function CategoryGridPage({
  crumbs,
  heading,
  description,
  categories,
  to,
  fallbackIcon,
  favorites = false,
  query,
  onQueryChange
}: Props): React.JSX.Element {
  const favoriteCategoryIds = useFavoriteCategoryIds()
  const sortMode = useCategorySortMode()
  const effectiveSortMode = favorites ? sortMode : 'alphabetical'

  const filteredCategories = useMemo(() => {
    const trimmed = query.trim().toLowerCase()
    if (!trimmed) return categories
    return categories.filter((cat) => cat.category_name.toLowerCase().includes(trimmed))
  }, [categories, query])

  const sortedCategories = useMemo(
    () => sortCategories(filteredCategories, effectiveSortMode, favoriteCategoryIds),
    [filteredCategories, effectiveSortMode, favoriteCategoryIds]
  )

  // The filter and sort controls stay reachable while scrolled (see below),
  // so a query or sort change can land deep in the grid — where the browser
  // just clamps the old scroll offset and the new top results sit offscreen.
  // Snap back to the top on every change so results always read from the
  // first card.
  const scrollRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [query, effectiveSortMode])

  return (
    // Same shape as the guide routes: the page owns the viewport height and
    // only the grid below scrolls, so the breadcrumb row's search + sort stay
    // put instead of scrolling away with the cards.
    <div className="h-full flex flex-col">
      <BreadCrumbs
        crumbs={crumbs}
        actions={
          <div className="flex items-center gap-2">
            <FilterInput value={query} onChange={onQueryChange} placeholder="Search" />
            {favorites && <CategorySortMenu />}
          </div>
        }
      />

      <div ref={scrollRef} className={`flex-1 min-h-0 overflow-y-auto ${pageBodyPaddingClass}`}>
        <div className="mb-8">
          <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold leading-8 tracking-tight text-foreground mb-2">
            {heading}
          </h2>
          <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-2xl">
            {description}
          </p>
        </div>

        {sortedCategories.length === 0 ? (
          <p className="text-[13px] md:text-[14px] text-on-surface-variant">
            {query.trim()
              ? `No categories match “${query.trim()}”.`
              : 'This source has no categories here.'}
          </p>
        ) : (
          <div className={cardGridClass}>
            {sortedCategories.map((cat) => (
              <CategoryCard
                key={cat.category_id}
                category={cat}
                to={to}
                fromQuery={query.trim() || undefined}
                fallbackIcon={fallbackIcon}
                favorited={favorites ? favoriteCategoryIds.has(cat.category_id) : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

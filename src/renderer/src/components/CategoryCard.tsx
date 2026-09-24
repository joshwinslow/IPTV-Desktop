import { type Category } from '@renderer/api/xtream-service'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@renderer/components/ui/context-menu'
import { toggleFavoriteCategory } from '@renderer/lib/categoryFavorites'
import { cn } from '@/lib/utils'
import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'
import {
  Tv,
  Trophy,
  Newspaper,
  Film,
  Baby,
  Globe,
  Music,
  Heart,
  Cpu,
  Gamepad2,
  Utensils,
  Plane,
  BookOpen,
  FlaskConical,
  Star,
  type LucideIcon
} from 'lucide-react'

// ─── Icon map ─────────────────────────────────────────────────────────────
// Categories are told apart by icon glyph + name, not by hue — DESIGN.md's
// One Accent Rule reserves saturated color for System Blue alone, so every
// chip shares the same bg-primary/15 + text-primary treatment already used
// for the Home page's Favorites chip (routes/index.tsx ViewFavoritesCard).

const KEYWORD_MAP: Array<[RegExp, LucideIcon]> = [
  [/sport/i, Trophy],
  [/news/i, Newspaper],
  [/movie|film|cinema/i, Film],
  [/kid|child|cartoon/i, Baby],
  [/doc|nature|wild/i, Globe],
  [/music|musi/i, Music],
  [/life|style|food|cook/i, Heart],
  [/tech|sci/i, Cpu],
  [/game|gaming/i, Gamepad2],
  [/food|cook|kitchen/i, Utensils],
  [/travel|tour/i, Plane],
  [/learn|edu|school/i, BookOpen],
  [/science|lab/i, FlaskConical]
]

function getCategoryIcon(name: string): LucideIcon {
  for (const [pattern, icon] of KEYWORD_MAP) {
    if (pattern.test(name)) return icon
  }
  return Tv
}

// ─── Category card ────────────────────────────────────────────────────────────

export default function CategoryCard({
  category,
  favorited
}: {
  category: Category
  favorited: boolean
}): React.JSX.Element {
  const { icon: Icon } = useMemo(
    () => ({ icon: getCategoryIcon(category.category_name) }),
    [category.category_name]
  )

  const toggle = (): void => {
    toggleFavoriteCategory({
      categoryId: category.category_id,
      categoryName: category.category_name
    })
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {/* The favorite toggle button is a sibling of the Link (not nested
            inside it) so it can be its own click target without a button
            landing inside an anchor. */}
        <div className="group relative rounded-2xl glass-card hover:-translate-y-0.5 transition-transform duration-300">
          <Link
            to="/categories/$categoryId"
            params={{ categoryId: category.category_id }}
            className="flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 cursor-pointer p-2 md:p-2.5 lg:p-2.5 xl:p-3 2xl:p-3"
          >
            <div className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg bg-primary/15 flex items-center justify-center flex-shrink-0">
              <Icon className="size-4 md:size-[18px] lg:size-[18px] xl:size-5 2xl:size-5 text-primary" />
            </div>
            <span className="flex-1 min-w-0 pr-6 md:pr-7 lg:pr-7 xl:pr-8 2xl:pr-8 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground line-clamp-2 leading-tight">
              {category.category_name}
            </span>
            {favorited && <span className="sr-only">, Favorited</span>}
          </Link>

          {/* Always visible once favorited; otherwise only on hover/focus so
              the grid stays uncluttered while still giving every card a
              directly clickable favorite affordance (no right-click needed
              to discover it). */}
          <button
            type="button"
            onClick={toggle}
            aria-label={
              favorited
                ? `Remove ${category.category_name} from Favorites`
                : `Add ${category.category_name} to Favorites`
            }
            className={cn(
              'absolute top-1.5 right-1.5 md:top-2 md:right-2 lg:top-2 lg:right-2 xl:top-2.5 xl:right-2.5 2xl:top-2.5 2xl:right-2.5 flex items-center justify-center rounded-full p-1 md:p-1 lg:p-1.5 xl:p-1.5 2xl:p-1.5 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              favorited
                ? 'opacity-100'
                : // group-focus-within would also match residual DOM focus a
                  // mouse click leaves on this button after toggling off, so
                  // it'd stay visible after the mouse moves away. Scope to
                  // :focus-visible instead — real keyboard focus only.
                  'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100'
            )}
          >
            <Star
              aria-hidden="true"
              className={cn(
                'size-4 md:size-[18px] lg:size-[18px] xl:size-5 2xl:size-5',
                favorited ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground'
              )}
            />
          </button>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={toggle}>
          <Star className={favorited ? 'fill-yellow-400 text-yellow-400' : ''} />
          {favorited ? 'Remove from Favorites' : 'Add to Favorites'}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

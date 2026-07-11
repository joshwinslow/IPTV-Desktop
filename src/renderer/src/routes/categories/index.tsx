import { getAllCategories, NoCredentialsError, type Category } from '@renderer/api/xtream-service'
import BreadCrumbs from '@renderer/components/BreadCrumbs'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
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
  type LucideIcon
} from 'lucide-react'

// ─── Icon + gradient map ─────────────────────────────────────────────────────

interface CategoryStyle {
  icon: LucideIcon
  gradient: string
}

const KEYWORD_MAP: Array<[RegExp, CategoryStyle]> = [
  [/sport/i, { icon: Trophy, gradient: 'from-blue-600 to-blue-800' }],
  [/news/i, { icon: Newspaper, gradient: 'from-red-600 to-red-800' }],
  [/movie|film|cinema/i, { icon: Film, gradient: 'from-amber-600 to-amber-800' }],
  [/kid|child|cartoon/i, { icon: Baby, gradient: 'from-orange-500 to-orange-700' }],
  [/doc|nature|wild/i, { icon: Globe, gradient: 'from-emerald-600 to-emerald-800' }],
  [/music|musi/i, { icon: Music, gradient: 'from-purple-600 to-purple-800' }],
  [/life|style|food|cook/i, { icon: Heart, gradient: 'from-rose-500 to-rose-700' }],
  [/tech|sci/i, { icon: Cpu, gradient: 'from-cyan-600 to-cyan-800' }],
  [/game|gaming/i, { icon: Gamepad2, gradient: 'from-violet-600 to-violet-800' }],
  [/food|cook|kitchen/i, { icon: Utensils, gradient: 'from-yellow-600 to-yellow-800' }],
  [/travel|tour/i, { icon: Plane, gradient: 'from-sky-600 to-sky-800' }],
  [/learn|edu|school/i, { icon: BookOpen, gradient: 'from-indigo-600 to-indigo-800' }],
  [/science|lab/i, { icon: FlaskConical, gradient: 'from-teal-600 to-teal-800' }]
]

const FALLBACK_GRADIENTS = [
  'from-blue-600 to-blue-800',
  'from-slate-600 to-slate-800',
  'from-zinc-600 to-zinc-800',
  'from-stone-600 to-stone-800',
  'from-neutral-600 to-neutral-800',
  'from-gray-600 to-gray-800'
]

function getCategoryStyle(name: string, index: number): CategoryStyle {
  for (const [pattern, style] of KEYWORD_MAP) {
    if (pattern.test(name)) return style
  }
  return {
    icon: Tv,
    gradient: FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length]
  }
}

// ─── No-credentials prompt ────────────────────────────────────────────────────

function NoCredentials(): React.JSX.Element {
  const router = useRouter()
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-12 text-center">
      <Tv size={48} className="text-muted-foreground" />
      <h2 className="text-[24px] font-semibold text-foreground">No source configured</h2>
      <p className="text-[14px] text-on-surface-variant max-w-sm">
        Add your IPTV server URL and credentials to start browsing channels.
      </p>
      <button
        onClick={() => router.navigate({ to: '/settings' })}
        className="mt-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-full text-[14px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
      >
        Go to Settings
      </button>
    </div>
  )
}

// ─── Category card ────────────────────────────────────────────────────────────

function CategoryCard({
  category,
  index
}: {
  category: Category
  index: number
}): React.JSX.Element {
  const { icon: Icon, gradient } = useMemo(
    () => getCategoryStyle(category.category_name, index),
    [category.category_name, index]
  )

  return (
    <Link
      to="/categories/$categoryId"
      params={{ categoryId: category.category_id }}
      className="group relative aspect-video rounded-2xl overflow-hidden border border-white/15 hover:border-white/30 shadow-lg shadow-black/10 hover:shadow-xl hover:shadow-black/20 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer block"
    >
      {/* Gradient background */}
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient}`} />
      {/* Specular sheen across the top of the glass */}
      <div className="absolute inset-0 bg-gradient-to-b from-white/20 via-white/5 to-transparent pointer-events-none" />
      {/* Subtle overlay darkens on hover */}
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors duration-300" />
      {/* Scale effect on the content */}
      <div className="absolute inset-0 flex flex-col justify-end p-4 transform group-hover:scale-[1.02] transition-transform duration-500 origin-center">
        <div className="flex items-center gap-3 text-white">
          <div className="w-10 h-10 rounded-full bg-white/20 backdrop-blur-md border border-white/30 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.4)] flex items-center justify-center flex-shrink-0">
            <Icon size={20} />
          </div>
          <span className="text-[18px] font-semibold leading-6 tracking-tight drop-shadow">
            {category.category_name}
          </span>
        </div>
      </div>
    </Link>
  )
}

// ─── Route ───────────────────────────────────────────────────────────────────

type LoaderResult = { categories: Category[] } | { noCredentials: true }

const RouteComponent = (): React.JSX.Element => {
  const data = Route.useLoaderData()

  if ('noCredentials' in data) return <NoCredentials />

  const { categories } = data

  return (
    <div className="p-8 pt-4">
      {/* Breadcrumb */}
      <div className="mb-4">
        <BreadCrumbs crumbs={[{ label: 'Home', to: '/' }, { label: 'Live TV' }]} />
      </div>

      <div className="mb-8">
        <h2 className="text-[24px] font-semibold leading-8 tracking-tight text-foreground mb-2">
          Categories
        </h2>
        <p className="text-[14px] text-on-surface-variant max-w-2xl">
          Browse our collection of live broadcast channels organised by genre for quick discovery.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {categories.map((cat, i) => (
          <CategoryCard key={cat.category_id} category={cat} index={i} />
        ))}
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

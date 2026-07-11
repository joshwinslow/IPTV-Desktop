import BreadCrumbs from '@renderer/components/BreadCrumbs'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Home, Star, Tv } from 'lucide-react'
import { useFavoriteStreams, type FavoriteStream } from '@renderer/lib/favorites'

export const Route = createFileRoute('/')({
  component: HomePage
})

function ViewFavoritesCard(): React.JSX.Element {
  return (
    <Link
      to="/favorites"
      className="group flex items-center gap-3 rounded-2xl glass-panel hover:-translate-y-0.5 transition-all duration-300 cursor-pointer p-2.5"
    >
      <div className="w-9 h-9 rounded-lg bg-primary/15 flex items-center justify-center flex-shrink-0">
        <Star size={18} className="text-primary fill-primary/40" />
      </div>
      <span className="text-[13px] font-semibold text-foreground leading-tight">
        Favorites
      </span>
    </Link>
  )
}

function FavoriteCard({ favorite }: { favorite: FavoriteStream }): React.JSX.Element {
  return (
    <Link
      to="/categories/$categoryId"
      params={{ categoryId: favorite.categoryId }}
      search={{ openStream: favorite.streamId }}
      className="group flex items-center gap-3 rounded-2xl glass-panel hover:-translate-y-0.5 transition-all duration-300 cursor-pointer p-2.5"
    >
      {favorite.streamIcon ? (
        <img
          src={favorite.streamIcon}
          alt=""
          className="w-9 h-9 rounded-lg object-contain bg-muted flex-shrink-0"
          onError={(e) => {
            ;(e.currentTarget as HTMLImageElement).style.display = 'none'
          }}
        />
      ) : (
        <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 text-[11px] font-bold text-muted-foreground uppercase">
          {favorite.streamName.slice(0, 3)}
        </div>
      )}
      <span className="text-[13px] font-semibold text-foreground line-clamp-2 leading-tight">
        {favorite.streamName}
      </span>
    </Link>
  )
}

function HomePage(): React.JSX.Element {
  const favorites = useFavoriteStreams()

  return (
    <div className="p-8 pt-4">
      {/* Breadcrumb */}
      <div className="mb-4">
        <BreadCrumbs crumbs={[{ label: 'Home' }]} />
      </div>

      <div className="mb-8">
        <h2 className="text-[24px] font-semibold leading-8 tracking-tight text-foreground mb-2">
          Welcome to IPTV Desktop
        </h2>
        <p className="text-[14px] text-on-surface-variant max-w-2xl">
          Your media dashboard. Jump into Live TV to browse channels, or check back soon for more.
        </p>
      </div>

      {favorites.length > 0 && (
        <div className="mb-8">
          <h3 className="text-[16px] font-semibold text-foreground mb-3">Favorites</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            <ViewFavoritesCard />
            {favorites.map((favorite) => (
              <FavoriteCard key={favorite.streamId} favorite={favorite} />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col items-center justify-center gap-4 py-20 text-center border border-dashed border-outline-variant rounded-2xl">
        <Home size={48} className="text-muted-foreground" />
        <p className="text-[14px] text-on-surface-variant max-w-sm">
          The home dashboard is coming soon.
        </p>
        <Link
          to="/categories"
          className="mt-2 flex items-center gap-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-full text-[14px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
        >
          <Tv size={16} />
          Browse Live TV
        </Link>
      </div>
    </div>
  )
}

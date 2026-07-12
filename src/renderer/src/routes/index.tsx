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
      className="group flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 rounded-2xl glass-panel hover:-translate-y-0.5 transition-all duration-300 cursor-pointer p-2 md:p-2.5 lg:p-2.5 xl:p-3 2xl:p-3"
    >
      <div className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg bg-primary/15 flex items-center justify-center flex-shrink-0">
        <Star className="size-4 md:size-[18px] lg:size-[18px] xl:size-5 2xl:size-5 text-primary fill-primary/40" />
      </div>
      <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground leading-tight">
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
      className="group flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 rounded-2xl glass-panel hover:-translate-y-0.5 transition-all duration-300 cursor-pointer p-2 md:p-2.5 lg:p-2.5 xl:p-3 2xl:p-3"
    >
      {favorite.streamIcon ? (
        <img
          src={favorite.streamIcon}
          alt=""
          className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg object-contain bg-muted flex-shrink-0"
          onError={(e) => {
            ;(e.currentTarget as HTMLImageElement).style.display = 'none'
          }}
        />
      ) : (
        <div className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 text-[10px] md:text-[11px] lg:text-[11px] xl:text-[12px] 2xl:text-[12px] font-bold text-muted-foreground uppercase">
          {favorite.streamName.slice(0, 3)}
        </div>
      )}
      <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground line-clamp-2 leading-tight">
        {favorite.streamName}
      </span>
    </Link>
  )
}

function HomePage(): React.JSX.Element {
  const favorites = useFavoriteStreams()

  return (
    <div className="p-6 md:p-7 lg:p-8 xl:p-8 2xl:p-8 pt-4">
      {/* Breadcrumb */}
      <div className="mb-4">
        <BreadCrumbs crumbs={[{ label: 'Home' }]} />
      </div>

      <div className="mb-8">
        <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold leading-8 tracking-tight text-foreground mb-2">
          Welcome to IPTV Desktop
        </h2>
        <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-2xl">
          Your media dashboard. Jump into Live TV to browse channels, or check back soon for more.
        </p>
      </div>

      {favorites.length > 0 && (
        <div className="mb-8">
          <h3 className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] font-semibold text-foreground mb-3">
            Favorites
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
            <ViewFavoritesCard />
            {favorites.map((favorite) => (
              <FavoriteCard key={favorite.streamId} favorite={favorite} />
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col items-center justify-center gap-4 py-16 md:py-18 lg:py-20 xl:py-20 2xl:py-20 text-center border border-dashed border-outline-variant rounded-2xl">
        <Home className="size-10 md:size-11 lg:size-12 xl:size-[52px] 2xl:size-14 text-muted-foreground" />
        <p className="text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-on-surface-variant max-w-sm">
          The home dashboard is coming soon.
        </p>
        <Link
          to="/categories"
          className="mt-2 flex items-center gap-2 px-5 md:px-6 lg:px-6 xl:px-7 2xl:px-7 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 bg-primary text-primary-foreground rounded-full text-[13px] md:text-[14px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] font-semibold shadow-[inset_0_1px_0_0_rgba(255,255,255,0.3),0_8px_20px_rgba(0,0,0,0.25)] hover:opacity-90 transition-opacity"
        >
          <Tv className="size-3.5 md:size-4 lg:size-4 xl:size-[18px] 2xl:size-5" />
          Browse Live TV
        </Link>
      </div>
    </div>
  )
}

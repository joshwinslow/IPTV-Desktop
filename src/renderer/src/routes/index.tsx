import BreadCrumbs from '@renderer/components/BreadCrumbs'
import CategoryCard from '@renderer/components/CategoryCard'
import ChannelListCard from '@renderer/components/ChannelListCard'
import ChannelListNameDialog from '@renderer/components/ChannelListNameDialog'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Star } from 'lucide-react'
import { useState } from 'react'
import { useFavoriteStreams, type FavoriteStream } from '@renderer/lib/favorites'
import { useFavoriteCategories } from '@renderer/lib/categoryFavorites'
import { useWatchProgress, type WatchProgress } from '@renderer/lib/watchProgress'
import { formatClock } from '@renderer/lib/duration'
import {
  deleteChannelList,
  renameChannelList,
  useChannelLists,
  type ChannelList
} from '@renderer/lib/channelLists'

export const Route = createFileRoute('/')({
  component: HomePage
})

function ViewFavoritesCard({
  to,
  ariaLabel
}: {
  to: '/favorites' | '/favorites/categories'
  ariaLabel: string
}): React.JSX.Element {
  return (
    <Link
      to={to}
      aria-label={ariaLabel}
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

// A partially watched movie or episode. Links back to the title's detail page
// (not straight into playback) so the resume position is confirmed rather than
// jumped into from a click on the Home page.
function ContinueWatchingCard({ entry }: { entry: WatchProgress }): React.JSX.Element {
  const pct = entry.durationSecs > 0 ? (entry.positionSecs / entry.durationSecs) * 100 : 0
  const label = entry.seriesTitle ? `${entry.seriesTitle} — ${entry.title}` : entry.title

  return (
    <Link
      to={entry.kind === 'movie' ? '/movies/$categoryId' : '/series/$categoryId'}
      params={{ categoryId: entry.categoryId }}
      search={{ open: entry.kind === 'movie' ? Number(entry.id) : entry.seriesId }}
      className="group flex items-center gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5 rounded-2xl glass-panel hover:-translate-y-0.5 transition-all duration-300 cursor-pointer p-2 md:p-2.5 lg:p-2.5 xl:p-3 2xl:p-3"
    >
      {entry.posterUrl ? (
        <img
          src={entry.posterUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg object-cover bg-muted flex-shrink-0"
          onError={(e) => {
            ;(e.currentTarget as HTMLImageElement).style.display = 'none'
          }}
        />
      ) : (
        <div className="size-8 md:size-9 lg:size-9 xl:size-10 2xl:size-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 text-[10px] md:text-[11px] font-bold text-muted-foreground uppercase">
          {entry.title.slice(0, 3)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <span className="block text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground line-clamp-2 leading-tight">
          {label}
        </span>
        <div className="mt-1 h-[3px] rounded-full bg-foreground/15 overflow-hidden">
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
        <span className="mt-0.5 block text-[10px] md:text-[11px] text-on-surface-variant">
          {formatClock(entry.positionSecs, entry.durationSecs)} of {formatClock(entry.durationSecs)}
        </span>
      </div>
    </Link>
  )
}

function HomePage(): React.JSX.Element {
  const favoriteStreams = useFavoriteStreams()
  const favoriteCategories = useFavoriteCategories()
  const channelLists = useChannelLists()
  const watchProgress = useWatchProgress()
  // List being renamed; the rename dialog is open while set.
  const [renaming, setRenaming] = useState<ChannelList | null>(null)

  const handleDelete = (list: ChannelList): void => {
    deleteChannelList(list.id)
  }

  return (
    <div>
      <BreadCrumbs crumbs={[{ label: 'Home' }]} />

      <div className="px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8 pb-6 md:pb-7 lg:pb-8 xl:pb-8 2xl:pb-8">
        {/* Nothing part-watched yet means no section at all — an empty
            "Continue Watching" heading is worse than its absence. */}
        {watchProgress.length > 0 && (
          <div className="mb-8">
            <h2 className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] font-semibold text-foreground mb-3">
              Continue Watching
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
              {watchProgress.slice(0, 12).map((entry) => (
                <ContinueWatchingCard key={`${entry.kind}:${entry.id}`} entry={entry} />
              ))}
            </div>
          </div>
        )}

        <div className="mb-8">
          <h2 className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] font-semibold text-foreground mb-3">
            Channels
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
            <ViewFavoritesCard to="/favorites" ariaLabel="View favorite channels" />
            {favoriteStreams.map((favorite) => (
              <FavoriteCard key={favorite.streamId} favorite={favorite} />
            ))}
          </div>
        </div>

        <div className="mb-8">
          <h2 className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] font-semibold text-foreground mb-3">
            Categories
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
            <ViewFavoritesCard to="/favorites/categories" ariaLabel="View favorite categories" />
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

        <div>
          <h2 className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] font-semibold text-foreground mb-3">
            Channel Lists
          </h2>
          {channelLists.length === 0 ? (
            <p className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] text-muted-foreground">
              Right-click a channel in the guide and choose “Add to Channel List” to create one.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-3.5">
              {channelLists.map((list) => (
                <ChannelListCard
                  key={list.id}
                  list={list}
                  onRename={setRenaming}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <ChannelListNameDialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null)
        }}
        title="Rename Channel List"
        submitLabel="Save"
        initialName={renaming?.name ?? ''}
        onSubmit={(name) => {
          if (renaming) renameChannelList(renaming.id, name)
        }}
      />
    </div>
  )
}

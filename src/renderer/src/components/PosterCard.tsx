import { cn } from '@/lib/utils'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@renderer/components/ui/context-menu'
import { Link } from '@tanstack/react-router'
import { Play, Star } from 'lucide-react'
import { useState } from 'react'

export type PosterRoute = '/movies/$categoryId' | '/series/$categoryId'

type Props = {
  title: string
  posterUrl?: string
  year?: number
  /** 0–10; rendered to one decimal. */
  rating?: number
  to: PosterRoute
  categoryId: string
  /** Opens this title's detail overlay on the grid route (`?open=`). */
  openId: number
  /** 0–100. Renders the resume bar across the bottom of the poster. */
  progressPct?: number
  /** Omit to hide the favorite affordance entirely. */
  favorited?: boolean
  onToggleFavorite?: () => void
}

/**
 * One title in a VOD poster grid. Structurally a sibling of CategoryCard —
 * same glass panel, hover lift, context menu, and favorite-button-outside-the-
 * Link arrangement (a <button> must not nest inside an <a>) — but built around
 * 2:3 artwork rather than an icon chip.
 */
export default function PosterCard({
  title,
  posterUrl,
  year,
  rating,
  to,
  categoryId,
  openId,
  progressPct,
  favorited,
  onToggleFavorite
}: Props): React.JSX.Element {
  // Panel artwork 404s often enough that a broken-image glyph would be a
  // routine sight — fall back to an initials tile like FavoriteCard does.
  const [artworkBroken, setArtworkBroken] = useState(false)
  const showArtwork = !!posterUrl && !artworkBroken

  const card = (
    <div className="group relative rounded-2xl glass-card hover:-translate-y-0.5 transition-transform duration-300">
      <Link
        to={to}
        params={{ categoryId }}
        search={{ open: openId }}
        className="block cursor-pointer p-1.5 md:p-2 lg:p-2 xl:p-2.5 2xl:p-2.5"
      >
        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-muted">
          {showArtwork ? (
            <img
              src={posterUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
              onError={() => setArtworkBroken(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center px-2 text-center text-[11px] md:text-[12px] lg:text-[12px] xl:text-[13px] 2xl:text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
              {title.slice(0, 12)}
            </div>
          )}

          {/* Hover scrim + play glyph. pointer-events-none so it never eats
              the Link's own click. */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
            <Play className="size-7 md:size-8 lg:size-9 xl:size-10 2xl:size-10 text-white fill-white" />
          </div>

          {progressPct !== undefined && progressPct > 0 && (
            <div className="absolute inset-x-0 bottom-0 h-[3px] md:h-[3px] lg:h-[4px] xl:h-[4px] 2xl:h-[5px] bg-black/50">
              <div
                className="h-full bg-primary"
                style={{ width: `${Math.min(100, progressPct)}%` }}
              />
            </div>
          )}
        </div>

        <div className="px-0.5 pt-1.5 pb-0.5">
          <div className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground line-clamp-2 leading-tight">
            {title}
          </div>
          {(year !== undefined || rating !== undefined) && (
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] text-on-surface-variant">
              {year !== undefined && <span>{year}</span>}
              {year !== undefined && rating !== undefined && (
                <span aria-hidden="true" className="opacity-50">
                  ·
                </span>
              )}
              {rating !== undefined && (
                // Unfilled, in the ambient text color — yellow means
                // "favorited" everywhere else, and the One Accent Rule allows
                // no second saturated hue for decoration.
                <span className="flex items-center gap-0.5">
                  <Star
                    aria-hidden="true"
                    className="size-3 md:size-3 lg:size-3.5 xl:size-3.5 2xl:size-4"
                  />
                  <span className="sr-only">Rated </span>
                  {rating.toFixed(1)}
                  <span className="sr-only"> out of 10</span>
                </span>
              )}
            </div>
          )}
        </div>
        {/* The resume bar is purely visual — without this a screen reader
            gets no signal that the title is partly watched. */}
        {progressPct !== undefined && progressPct > 0 && (
          <span className="sr-only">, {Math.round(progressPct)}% watched</span>
        )}
        {favorited && <span className="sr-only">, Favorited</span>}
      </Link>

      {favorited !== undefined && onToggleFavorite && (
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={favorited ? `Remove ${title} from Favorites` : `Add ${title} to Favorites`}
          className={cn(
            'absolute top-3 right-3 md:top-3.5 md:right-3.5 flex items-center justify-center rounded-full bg-black/50 p-1.5 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            favorited
              ? 'opacity-100'
              : // :focus-visible only — group-focus-within would also match the
                // residual DOM focus a mouse click leaves on this button.
                'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100'
          )}
        >
          <Star
            aria-hidden="true"
            className={cn(
              'size-4 md:size-[18px] lg:size-[18px] xl:size-5 2xl:size-5',
              favorited ? 'fill-yellow-400 text-yellow-400' : 'text-white'
            )}
          />
        </button>
      )}
    </div>
  )

  if (favorited === undefined || !onToggleFavorite) return card

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{card}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onClick={onToggleFavorite}>
          <Star className={favorited ? 'fill-yellow-400 text-yellow-400' : ''} />
          {favorited ? 'Remove from Favorites' : 'Add to Favorites'}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

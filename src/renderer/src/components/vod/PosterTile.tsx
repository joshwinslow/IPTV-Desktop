import { posterSource } from '@renderer/lib/tmdbImage'
import { cn } from '@/lib/utils'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

export type PosterRoute = '/movies/$categoryId' | '/series/$categoryId'

type Props = {
  title: string
  posterUrl?: string
  /** 0–100. Adds the in-poster progress bar and the "Continue Watching" caption. */
  progressPct?: number
  to: PosterRoute
  categoryId: string
  /** Opens this title's detail page on its category route (`?open=`). */
  openId: number
  /** The grid's active filter, forwarded so the detail page's breadcrumb can restore it. */
  fromQuery?: string
  /** The image `sizes` hint, matching how wide the caller lays the tile out. */
  sizes: string
  /** Width / layout classes from the caller (a fixed row width, or a grid cell). */
  className?: string
}

/**
 * One title as just its artwork — no card, no title, no year or rating — used
 * by both the browse rows and the full category grid. The poster's key art
 * carries the title, which is the streaming-service convention; the name still
 * reaches screen readers through the link label and mouse users as a tooltip.
 * A started title gets a progress bar inside the poster and a faint
 * "Continue Watching" caption under it.
 */
export default function PosterTile({
  title,
  posterUrl,
  progressPct,
  to,
  categoryId,
  openId,
  fromQuery,
  sizes,
  className
}: Props): React.JSX.Element {
  // Panel artwork 404s often enough that a broken-image glyph would be a
  // routine sight; with no caption to fall back on, the tile shows the name.
  const [artworkBroken, setArtworkBroken] = useState(false)
  const artwork = posterUrl && !artworkBroken ? posterSource(posterUrl) : undefined
  const progress =
    progressPct !== undefined && progressPct > 0 ? Math.min(100, progressPct) : undefined
  const label =
    progress === undefined ? title : `${title}, continue watching, ${Math.round(progress)}% watched`

  return (
    <Link
      to={to}
      params={{ categoryId }}
      search={fromQuery ? { open: openId, q: fromQuery } : { open: openId }}
      aria-label={label}
      title={title}
      className={cn('group/poster block rounded-xl focus-visible:outline-none', className)}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-surface-container shadow-[var(--glass-shadow)] transition-transform duration-300 group-hover/poster:-translate-y-1 group-focus-visible/poster:ring-2 group-focus-visible/poster:ring-ring motion-reduce:transition-none motion-reduce:group-hover/poster:translate-y-0">
        {artwork ? (
          <img
            src={artwork.src}
            srcSet={artwork.srcSet}
            sizes={sizes}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            onError={() => setArtworkBroken(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-3 text-center text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[15px] font-semibold leading-snug text-on-surface-variant line-clamp-5">
            {title}
          </div>
        )}

        {/* Inset rather than flush with the bottom edge, so it clears the
            poster's rounded corners. The dark track reads on any artwork. */}
        {progress !== undefined && (
          <div
            aria-hidden="true"
            className="absolute inset-x-2 bottom-2 md:inset-x-2 md:bottom-2 lg:inset-x-2.5 lg:bottom-2.5 xl:inset-x-2.5 xl:bottom-2.5 2xl:inset-x-3 2xl:bottom-3 h-[3px] md:h-[3px] lg:h-1 xl:h-1 2xl:h-1 overflow-hidden rounded-full bg-black/55 shadow-[0_0_0_1px_rgba(0,0,0,0.15)]"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      {progress !== undefined && (
        <div
          aria-hidden="true"
          className="mt-2 md:mt-2 lg:mt-2.5 xl:mt-2.5 2xl:mt-3 px-0.5 text-[11px] md:text-[11px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-medium text-on-surface-variant opacity-80"
        >
          Continue Watching
        </div>
      )}
    </Link>
  )
}

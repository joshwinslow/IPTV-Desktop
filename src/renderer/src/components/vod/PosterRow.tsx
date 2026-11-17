import { type PosterItem } from '@renderer/components/PosterGridPage'
import PosterTile, { type PosterRoute } from '@renderer/components/vod/PosterTile'
import { POSTER_SIZES, POSTER_WIDTH } from '@renderer/lib/vodRows'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@renderer/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Ellipsis, Pin, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'

/** A poster in a row. Carries its own category: Continue Watching mixes them. */
export type RowItem = PosterItem & { categoryId: string }

export type RowAction = { label: string; icon: LucideIcon; onSelect: () => void }

type Props = {
  heading: string
  /** Category rows link their heading to the full A–Z grid; Continue Watching has none. */
  categoryId?: string
  /** Titles in the whole category — drives the "See all" tile. */
  total?: number
  items: RowItem[]
  to: PosterRoute
  pinned?: boolean
  /** Pin / hide. Offered from a hover "…" button and from right-click on the heading. */
  actions?: RowAction[]
}

// The strip bleeds through the page's side padding to the window-content edge
// (Netflix-style), then pads itself back in so the first poster still lines up
// with the heading. Must mirror pageBodyPaddingClass's horizontal steps.
const BLEED = '-mx-6 md:-mx-7 lg:-mx-8 xl:-mx-8 2xl:-mx-8 px-6 md:px-7 lg:px-8 xl:px-8 2xl:px-8'
const SNAP_PADDING = 'scroll-px-6 md:scroll-px-7 lg:scroll-px-8 xl:scroll-px-8 2xl:scroll-px-8'

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export default function PosterRow({
  heading,
  categoryId,
  total,
  items,
  to,
  pinned,
  actions
}: Props): React.JSX.Element {
  const headingId = useId()
  const scrollerRef = useRef<HTMLDivElement>(null)
  // Which ends still have posters past them. Starts "at both ends" so no
  // chevron flashes in before the first measurement.
  const [edges, setEdges] = useState({ atStart: true, atEnd: true })

  const measure = useCallback(() => {
    const el = scrollerRef.current
    if (!el) return
    const atStart = el.scrollLeft <= 1
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
    setEdges((prev) =>
      prev.atStart === atStart && prev.atEnd === atEnd ? prev : { atStart, atEnd }
    )
  }, [])

  useEffect(() => {
    // Deferred a frame so the strip has laid out before it's measured.
    const frame = requestAnimationFrame(measure)
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', measure)
    }
  }, [measure, items.length])

  // Mouse wheels only scroll vertically, so without these a desktop user with
  // no trackpad has no way to reach the rest of the row.
  const page = (direction: -1 | 1): void => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollBy({
      left: direction * el.clientWidth * 0.85,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth'
    })
  }

  // Only when the row is actually a sample — a category that fits entirely
  // in its row has nothing more to see.
  const seeAllId =
    categoryId !== undefined && total !== undefined && total > items.length ? categoryId : undefined
  const countLabel = total?.toLocaleString()

  const headingText = (
    <h2
      id={headingId}
      className="min-w-0 text-[15px] md:text-[16px] lg:text-[17px] xl:text-[18px] 2xl:text-[19px] font-semibold tracking-tight text-foreground"
    >
      {categoryId !== undefined ? (
        <Link
          to={to}
          params={{ categoryId }}
          className="group/link inline-flex max-w-full items-center gap-0.5 rounded-md hover:text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="truncate">{heading}</span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5 flex-shrink-0 text-on-surface-variant transition-transform group-hover/link:translate-x-0.5 group-hover/link:text-primary"
          />
        </Link>
      ) : (
        heading
      )}
    </h2>
  )

  return (
    <section
      aria-labelledby={headingId}
      className="group/row mb-6 md:mb-7 lg:mb-8 xl:mb-8 2xl:mb-9"
    >
      <div className="mb-1.5 md:mb-2 lg:mb-2 xl:mb-2.5 2xl:mb-2.5 flex items-center gap-2 md:gap-2 lg:gap-2.5 xl:gap-2.5 2xl:gap-3 min-h-8">
        {actions ? (
          <ContextMenu>
            <ContextMenuTrigger asChild>{headingText}</ContextMenuTrigger>
            <ContextMenuContent>
              {actions.map(({ label, icon: Icon, onSelect }) => (
                <ContextMenuItem key={label} onClick={onSelect}>
                  <Icon />
                  {label}
                </ContextMenuItem>
              ))}
            </ContextMenuContent>
          </ContextMenu>
        ) : (
          headingText
        )}

        {pinned && (
          <Pin
            role="img"
            aria-label="Pinned"
            className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-[17px] flex-shrink-0 text-on-surface-variant"
          />
        )}
        {countLabel && (
          <span className="flex-shrink-0 text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[14px] tabular-nums text-on-surface-variant">
            {countLabel}
          </span>
        )}

        {actions && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`${heading} options`}
              className="flex-shrink-0 rounded-full p-1 md:p-1 lg:p-1.5 xl:p-1.5 2xl:p-1.5 text-on-surface-variant transition-opacity hover:text-foreground hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
            >
              <Ellipsis className="size-4 md:size-4 lg:size-[17px] xl:size-[18px] 2xl:size-[18px]" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {actions.map(({ label, icon: Icon, onSelect }) => (
                <DropdownMenuItem key={label} onSelect={onSelect}>
                  <Icon />
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="relative">
        <div
          ref={scrollerRef}
          onScroll={measure}
          className={cn(
            BLEED,
            SNAP_PADDING,
            // An overflow-x strip clips overflow-y too, so it needs room for
            // the poster's hover lift above and its glass shadow (8px down,
            // 32px blur) below. The negative bottom margin gives that room
            // back to the layout; it stays inside the row's own bottom margin
            // (mb-6 at minimum), so it never reaches over the next row's
            // heading. The shadow runs ~40px, past the 24px of room, so the
            // mask fades that padding band to transparent — otherwise the
            // shadow ends in a hard line at the strip's edge. The fade starts
            // exactly where the posters end, so it never touches artwork.
            'flex items-start gap-2.5 md:gap-3 lg:gap-3 xl:gap-3.5 2xl:gap-4 overflow-x-auto snap-x snap-mandatory pt-1 pb-6 -mb-5',
            '[mask-image:linear-gradient(to_bottom,#000_calc(100%_-_1.5rem),transparent)]',
            // The chevrons and trackpads do the scrolling; a permanent
            // scrollbar under every row would be 30 lines of chrome.
            '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
          )}
        >
          {items.map((item) => (
            <PosterTile
              key={`${item.categoryId}:${item.id}`}
              title={item.title}
              posterUrl={item.posterUrl}
              progressPct={item.progressPct}
              to={to}
              categoryId={item.categoryId}
              openId={item.id}
              sizes={POSTER_SIZES}
              className={cn(POSTER_WIDTH, 'flex-shrink-0 snap-start')}
            />
          ))}

          {seeAllId !== undefined && (
            <Link
              to={to}
              params={{ categoryId: seeAllId }}
              aria-label={`See all ${countLabel} in ${heading}`}
              className={cn(
                POSTER_WIDTH,
                'aspect-[2/3] flex-shrink-0 snap-start flex flex-col items-center justify-center gap-2 md:gap-2 lg:gap-2.5 xl:gap-2.5 2xl:gap-3 rounded-xl glass-card hover:-translate-y-1 transition-transform duration-300 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              )}
            >
              <span className="flex items-center justify-center rounded-full bg-primary/15 size-10 md:size-11 lg:size-12 xl:size-12 2xl:size-14">
                <ChevronRight className="size-5 md:size-5 lg:size-6 xl:size-6 2xl:size-7 text-primary" />
              </span>
              <span className="text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px] font-semibold text-foreground">
                See all
              </span>
              <span className="-mt-1.5 text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] tabular-nums text-on-surface-variant">
                {countLabel}
              </span>
            </Link>
          )}
        </div>

        {/* Centred on the artwork, not on the strip: a started title's
            caption makes the strip taller than the posters. Hidden at the
            respective end. */}
        {!edges.atStart && (
          <ScrollButton direction="left" heading={heading} onClick={() => page(-1)} />
        )}
        {!edges.atEnd && (
          <ScrollButton direction="right" heading={heading} onClick={() => page(1)} />
        )}
      </div>
    </section>
  )
}

function ScrollButton({
  direction,
  heading,
  onClick
}: {
  direction: 'left' | 'right'
  heading: string
  onClick: () => void
}): React.JSX.Element {
  const Icon = direction === 'left' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Scroll ${heading} ${direction}`}
      className={cn(
        'absolute top-[46%] -translate-y-1/2 flex items-center justify-center rounded-full glass-panel text-foreground p-2 md:p-2 lg:p-2.5 xl:p-2.5 2xl:p-3',
        'opacity-0 transition-opacity duration-200 group-hover/row:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        direction === 'left'
          ? '-left-3 md:-left-3.5 lg:-left-4 xl:-left-4 2xl:-left-4'
          : '-right-3 md:-right-3.5 lg:-right-4 xl:-right-4 2xl:-right-4'
      )}
    >
      <Icon className="size-5 md:size-5 lg:size-[22px] xl:size-[22px] 2xl:size-6" />
    </button>
  )
}

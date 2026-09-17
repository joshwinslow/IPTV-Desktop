import type { TitleMetadata } from '@renderer/api/titleMetadata'
import { formatRuntime } from '@renderer/lib/duration'
import { Star } from 'lucide-react'
import { useState } from 'react'

type Props = {
  metadata: TitleMetadata
  /** Play / Resume controls — supplied by the route, which owns playback. */
  actions?: React.ReactNode
  /** Season + episode browser for series. */
  children?: React.ReactNode
  /** Detail metadata is still loading; the header renders from list data. */
  loading?: boolean
}

/**
 * Shared detail layout for a movie or a series.
 *
 * Reads only TitleMetadata, never raw panel JSON — and every field but the
 * title is optional there, which is not defensive theater: panel metadata is
 * operator-scraped, so a title with nothing but a name and a poster is a
 * routine case. Each block below disappears rather than rendering an empty
 * label, and the layout has to still read as finished when they all do.
 */
export default function VodDetail({
  metadata,
  actions,
  children,
  loading = false
}: Props): React.JSX.Element {
  const [posterBroken, setPosterBroken] = useState(false)
  const [backdropBroken, setBackdropBroken] = useState(false)

  const showPoster = !!metadata.posterUrl && !posterBroken
  const showBackdrop = !!metadata.backdropUrl && !backdropBroken
  const runtime = metadata.runtimeSecs ? formatRuntime(metadata.runtimeSecs) : ''

  const facts = [
    metadata.year !== undefined ? String(metadata.year) : '',
    runtime,
    metadata.genres?.join(', ') ?? ''
  ].filter(Boolean)

  return (
    <div className="relative">
      {/* Backdrop wash. Sits behind the content and fades into the page
          background rather than being a hard-edged banner. Rounded less than
          the poster (rounded-lg vs. the poster's rounded-2xl) so the two
          don't read as the same shape stacked on each other. */}
      {showBackdrop && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-64 md:h-72 lg:h-80 xl:h-88 2xl:h-96 overflow-hidden rounded-lg"
        >
          <img
            src={metadata.backdropUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover opacity-25"
            onError={() => setBackdropBroken(true)}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background" />
        </div>
      )}

      <div className="relative flex flex-col gap-5 pt-4 pl-4 md:flex-row md:gap-6 md:pt-5 md:pl-5 lg:gap-7 lg:pt-6 lg:pl-6 xl:gap-8 xl:pt-7 xl:pl-7 2xl:pt-8 2xl:pl-8">
        <div className="w-36 md:w-44 lg:w-52 xl:w-56 2xl:w-60 flex-shrink-0">
          <div className="aspect-[2/3] w-full overflow-hidden rounded-2xl glass-panel">
            {showPoster ? (
              <img
                src={metadata.posterUrl}
                alt=""
                decoding="async"
                className="h-full w-full object-cover"
                onError={() => setPosterBroken(true)}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center px-3 text-center text-[12px] md:text-[13px] font-bold uppercase tracking-wide text-muted-foreground">
                {metadata.title.slice(0, 20)}
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          {/* 20→28px: the page-heading run from DESIGN.md's UI scale. 30/32/34
              would be new steps off the documented ramp. */}
          <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-semibold leading-tight tracking-tight text-foreground">
            {metadata.title}
          </h2>

          {(facts.length > 0 || metadata.rating !== undefined) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] md:text-[13px] lg:text-[14px] xl:text-[14px] 2xl:text-[15px] text-on-surface-variant">
              {metadata.rating !== undefined && (
                // Unfilled, in the ambient text color: yellow is reserved for
                // "favorited" across the app, and DESIGN.md's One Accent Rule
                // allows no second saturated hue for decoration.
                <span className="flex items-center gap-1">
                  <Star
                    aria-hidden="true"
                    className="size-3.5 md:size-3.5 lg:size-4 xl:size-4 2xl:size-[18px]"
                  />
                  <span className="sr-only">Rated </span>
                  {metadata.rating.toFixed(1)}
                  <span className="sr-only"> out of 10</span>
                </span>
              )}
              {facts.map((fact, index) => (
                <span key={fact} className="flex items-center gap-2.5">
                  {(index > 0 || metadata.rating !== undefined) && (
                    <span aria-hidden="true" className="opacity-50">
                      ·
                    </span>
                  )}
                  {fact}
                </span>
              ))}
            </div>
          )}

          {actions && <div className="mt-4 flex flex-wrap items-center gap-2.5">{actions}</div>}

          {metadata.plot ? (
            <p className="mt-4 max-w-3xl text-[13px] md:text-[14px] lg:text-[15px] xl:text-[15px] 2xl:text-[16px] leading-relaxed text-on-surface-variant">
              {metadata.plot}
            </p>
          ) : (
            loading && (
              <p className="mt-4 text-[13px] md:text-[14px] text-on-surface-variant animate-pulse">
                Loading details…
              </p>
            )
          )}

          {(metadata.director || metadata.cast) && (
            <dl className="mt-4 space-y-1.5 text-[12px] md:text-[13px] lg:text-[14px] 2xl:text-[15px]">
              {metadata.director && (
                <div className="flex gap-2">
                  <dt className="flex-shrink-0 font-semibold text-foreground">Director</dt>
                  <dd className="min-w-0 text-on-surface-variant">{metadata.director}</dd>
                </div>
              )}
              {metadata.cast && (
                <div className="flex gap-2">
                  <dt className="flex-shrink-0 font-semibold text-foreground">Cast</dt>
                  <dd className="min-w-0 text-on-surface-variant">{metadata.cast.join(', ')}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      </div>

      {children && <div className="relative mt-7 md:mt-8 lg:mt-9">{children}</div>}
    </div>
  )
}

import type { TitleMetadata } from '@renderer/api/titleMetadata'
import { formatRuntime } from '@renderer/lib/duration'
import { backdropSource, posterSource } from '@renderer/lib/tmdbImage'
import { cn } from '@/lib/utils'
import { ArrowLeft, Star } from 'lucide-react'
import { useState } from 'react'

type Props = {
  metadata: TitleMetadata
  /** Back to wherever the title was opened from; drawn over the artwork. */
  back?: { label: string; onClick: () => void }
  /** Play / Resume controls — supplied by the route, which owns playback. */
  actions?: React.ReactNode
  /** Season + episode browser for series. */
  children?: React.ReactNode
  /** Detail metadata is still loading; the header renders from list data. */
  loading?: boolean
}

/**
 * Shared detail layout for a movie or a series: the backdrop at full strength
 * as a hero, with the title, facts, actions and plot laid over its lower left
 * (Apple TV / Disney+ shape). An earlier version washed the backdrop out to 25%
 * and faded it into the page halfway down, which read as a broken image.
 *
 * Reads only TitleMetadata, never raw panel JSON — and every field but the
 * title is optional there, which is not defensive theater: panel metadata is
 * operator-scraped, so a title with nothing but a name and a poster is a
 * routine case. Each block below disappears rather than rendering an empty
 * label, and the layout has to still read as finished when they all do.
 *
 * Artwork layers, back to front: a blurred blow-up of the poster (always
 * there, so the hero never flashes empty), then the backdrop fading in over it
 * once loaded. Movies only learn their backdrop from `get_vod_info`, so on a
 * movie the blur is what shows for the first few hundred ms. A title with no
 * usable backdrop keeps the blur and shows the poster itself beside the text.
 */
export default function VodDetail({
  metadata,
  back,
  actions,
  children,
  loading = false
}: Props): React.JSX.Element {
  const [posterBroken, setPosterBroken] = useState(false)
  const [backdropBroken, setBackdropBroken] = useState(false)
  const [backdropLoaded, setBackdropLoaded] = useState(false)

  const showPoster = !!metadata.posterUrl && !posterBroken
  const showBackdrop = !!metadata.backdropUrl && !backdropBroken
  // Only once it's known there's no backdrop coming — otherwise a movie's
  // poster would pop in beside the text and then vanish when the detail call
  // delivers its backdrop.
  const showPosterBeside = showPoster && !showBackdrop && !loading
  const runtime = metadata.runtimeSecs ? formatRuntime(metadata.runtimeSecs) : ''

  const facts = [
    metadata.year !== undefined ? String(metadata.year) : '',
    runtime,
    metadata.genres?.join(', ') ?? ''
  ].filter(Boolean)

  return (
    <div>
      <section className="relative isolate flex flex-col justify-end overflow-hidden rounded-2xl bg-surface-container min-h-[min(360px,72vh)] md:min-h-[min(420px,72vh)] lg:min-h-[min(480px,72vh)] xl:min-h-[min(540px,72vh)] 2xl:min-h-[min(620px,72vh)]">
        <div aria-hidden="true" className="absolute inset-0 -z-10">
          {showPoster && (
            <img
              {...posterSource(metadata.posterUrl!)}
              sizes="500px"
              alt=""
              decoding="async"
              className="h-full w-full scale-125 object-cover blur-3xl saturate-150 opacity-70"
              onError={() => setPosterBroken(true)}
            />
          )}
          {showBackdrop && (
            <img
              key={metadata.backdropUrl}
              {...backdropSource(metadata.backdropUrl!)}
              sizes="100vw"
              alt=""
              decoding="async"
              onLoad={() => setBackdropLoaded(true)}
              onError={() => setBackdropBroken(true)}
              className={cn(
                'absolute inset-0 h-full w-full object-cover object-[center_25%] transition-opacity duration-500 motion-reduce:transition-none',
                backdropLoaded ? 'opacity-100' : 'opacity-0'
              )}
            />
          )}
          {/* Two scrims instead of one fade: dark behind the text column on
              the left and along the bottom, leaving the rest of the artwork
              at full strength. White text over them holds up in both themes,
              which is why the hero doesn't use the theme's text tokens. */}
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
        </div>

        {back && (
          <button
            type="button"
            onClick={back.onClick}
            aria-label={back.label}
            className="absolute top-4 left-4 md:top-5 md:left-5 lg:top-6 lg:left-6 xl:top-6 xl:left-6 2xl:top-7 2xl:left-7 inline-flex p-2 md:p-2.5 lg:p-2.5 xl:p-2.5 2xl:p-3 rounded-full glass-panel text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="size-4 md:size-[17px] lg:size-[18px] xl:size-[18px] 2xl:size-5" />
          </button>
        )}

        <div className="flex items-end gap-5 md:gap-6 lg:gap-7 xl:gap-8 2xl:gap-9 p-5 pt-20 md:p-7 md:pt-24 lg:p-8 lg:pt-24 xl:p-10 xl:pt-28 2xl:p-12 2xl:pt-32">
          {showPosterBeside && (
            <img
              {...posterSource(metadata.posterUrl!)}
              sizes="240px"
              alt=""
              decoding="async"
              className="hidden sm:block w-32 md:w-36 lg:w-44 xl:w-48 2xl:w-56 flex-shrink-0 aspect-[2/3] rounded-xl object-cover shadow-[var(--glass-shadow)]"
            />
          )}

          <div className="min-w-0 max-w-2xl xl:max-w-3xl text-white">
            <h2 className="text-[20px] md:text-[22px] lg:text-[24px] xl:text-[26px] 2xl:text-[28px] font-bold leading-[1.1] tracking-tight text-balance [text-shadow:0_2px_12px_rgba(0,0,0,0.45)]">
              {metadata.title}
            </h2>

            {(facts.length > 0 || metadata.rating !== undefined) && (
              <div className="mt-2 md:mt-2.5 lg:mt-3 xl:mt-3 2xl:mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] md:text-[13px] lg:text-[14px] xl:text-[14px] 2xl:text-[15px] text-white/80">
                {metadata.rating !== undefined && (
                  // Unfilled, not yellow: yellow is reserved for "favorited"
                  // across the app, and DESIGN.md's One Accent Rule allows no
                  // second saturated hue for decoration.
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

            {actions && (
              <div className="mt-4 md:mt-5 lg:mt-5 xl:mt-6 2xl:mt-6 flex flex-wrap items-center gap-2.5">
                {actions}
              </div>
            )}

            {metadata.plot ? (
              <p className="mt-4 md:mt-5 lg:mt-5 xl:mt-6 2xl:mt-6 text-[13px] md:text-[14px] lg:text-[15px] xl:text-[15px] 2xl:text-[16px] leading-relaxed text-white/85 line-clamp-4 lg:line-clamp-5">
                {metadata.plot}
              </p>
            ) : (
              loading && (
                <p className="mt-4 text-[13px] md:text-[14px] text-white/70 motion-safe:animate-pulse">
                  Loading details…
                </p>
              )
            )}

            {(metadata.director || metadata.cast) && (
              <dl className="mt-3 md:mt-4 lg:mt-4 xl:mt-5 2xl:mt-5 space-y-1 text-[12px] md:text-[13px] lg:text-[13px] xl:text-[14px] 2xl:text-[14px]">
                {metadata.director && (
                  <div className="flex gap-2">
                    <dt className="flex-shrink-0 font-semibold text-white/90">Director</dt>
                    <dd className="min-w-0 truncate text-white/70">{metadata.director}</dd>
                  </div>
                )}
                {metadata.cast && (
                  <div className="flex gap-2">
                    <dt className="flex-shrink-0 font-semibold text-white/90">Cast</dt>
                    <dd className="min-w-0 line-clamp-1 text-white/70">
                      {metadata.cast.join(', ')}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </div>
      </section>

      {children && <div className="mt-7 md:mt-8 lg:mt-9 xl:mt-10 2xl:mt-10">{children}</div>}
    </div>
  )
}

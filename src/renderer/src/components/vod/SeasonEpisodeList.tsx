import type { Episode, SeriesInfo } from '@renderer/api/vod-service'
import { cn } from '@/lib/utils'
import { formatRuntime } from '@renderer/lib/duration'
import { Play } from 'lucide-react'
import { useState } from 'react'

type Props = {
  series: SeriesInfo
  onPlay: (episode: Episode) => void
  /** 0–100 resume bar for a partially watched episode, else undefined. */
  progressFor?: (episode: Episode) => number | undefined
}

/**
 * Season selector plus the episode rows for the selected season. Reads the
 * already-normalized SeriesInfo — panels disagree wildly on the raw shape of
 * `episodes`, and all of that is resolved in vod-service.ts, not here.
 */
export default function SeasonEpisodeList({
  series,
  onPlay,
  progressFor
}: Props): React.JSX.Element {
  const seasonNumbers = series.seasons.map((s) => s.season_number)
  const [selected, setSelected] = useState(() => seasonNumbers[0] ?? 1)
  const episodes = series.episodes[String(selected)] ?? []

  if (seasonNumbers.length === 0) {
    return (
      <p className="text-[13px] md:text-[14px] text-on-surface-variant">
        This series has no episodes listed.
      </p>
    )
  }

  return (
    <div>
      {/* A single-season series doesn't need a picker to choose from one
          option — the heading alone carries it. */}
      {seasonNumbers.length > 1 ? (
        // Plain toggle buttons with aria-pressed, deliberately not
        // role="tab"/"tablist": the ARIA tabs pattern requires a matching
        // tabpanel and arrow-key roving focus, and announcing a tab that
        // controls no tabpanel is worse for a screen reader than a labelled
        // group of buttons.
        <div className="mb-4 flex flex-wrap gap-1.5 md:gap-2" role="group" aria-label="Seasons">
          {series.seasons.map((season) => {
            const active = season.season_number === selected
            return (
              <button
                key={season.season_number}
                aria-pressed={active}
                onClick={() => setSelected(season.season_number)}
                className={cn(
                  'rounded-full px-3.5 py-1.5 md:px-4 md:py-2 lg:px-4 lg:py-2 xl:px-5 xl:py-2.5 2xl:px-5 2xl:py-2.5 text-[12px] md:text-[13px] lg:text-[14px] xl:text-[14px] 2xl:text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-primary/15 text-primary-ink'
                    : 'glass-panel text-on-surface-variant hover:text-foreground'
                )}
              >
                {season.name || `Season ${season.season_number}`}
              </button>
            )
          })}
        </div>
      ) : (
        <h3 className="mb-4 text-[15px] md:text-[16px] lg:text-[17px] font-semibold text-foreground">
          {series.seasons[0]?.name || `Season ${selected}`}
        </h3>
      )}

      <ul className="space-y-1.5 md:space-y-2">
        {episodes.map((episode) => {
          const runtime = episode.info?.duration_secs
            ? formatRuntime(episode.info.duration_secs)
            : ''
          const progressPct = progressFor?.(episode)
          return (
            <li key={episode.id}>
              <button
                onClick={() => onPlay(episode)}
                className="group w-full flex items-start gap-3 md:gap-4 rounded-2xl glass-card p-2.5 md:p-3 lg:p-3.5 text-left transition-transform duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative aspect-video w-28 md:w-32 lg:w-36 xl:w-40 2xl:w-44 flex-shrink-0 overflow-hidden rounded-xl bg-muted">
                  {episode.info?.movie_image ? (
                    <img
                      src={episode.info.movie_image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                      }}
                    />
                  ) : null}
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <Play className="size-6 md:size-7 text-white fill-white" />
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

                <div className="min-w-0 flex-1 py-0.5">
                  <div className="flex items-baseline gap-2">
                    <span className="flex-shrink-0 text-[12px] md:text-[13px] font-bold tabular-nums text-on-surface-variant">
                      {episode.episode_num}
                    </span>
                    <span className="min-w-0 truncate text-[13px] md:text-[14px] lg:text-[15px] font-semibold text-foreground">
                      {episode.title}
                    </span>
                    {runtime && (
                      <span className="ml-auto flex-shrink-0 text-[11px] md:text-[12px] text-on-surface-variant">
                        {runtime}
                      </span>
                    )}
                  </div>
                  {episode.info?.plot && (
                    <p className="mt-1 line-clamp-2 text-[12px] md:text-[13px] leading-snug text-on-surface-variant">
                      {episode.info.plot}
                    </p>
                  )}
                </div>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

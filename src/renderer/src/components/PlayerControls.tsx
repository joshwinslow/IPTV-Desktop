import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import Hls, { type Level, type MediaPlaylist } from 'hls.js'
import {
  AudioLines,
  Check,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import type { ElectronicProgramGuide } from '@renderer/api/xtream-service'
import { getSessionVolume } from '@renderer/lib/playerSettings'
import { formatClock } from '@renderer/lib/duration'
import type { Timeline } from '@renderer/lib/useVodTimeline'

type Props = {
  video: HTMLVideoElement | null
  // null on the ffmpeg proxy path, where there is nothing to pick — the
  // quality/audio button hides itself.
  hls: Hls | null
  // Fullscreen targets the player container (not the video element) so the
  // glass overlays keep rendering in fullscreen.
  containerRef: React.RefObject<HTMLDivElement | null>
  streamName?: string
  streamIcon?: string
  epgChannelId?: string
  dolby: boolean
  // Lets the player hold the controls visible while the picker menu is open
  onMenuOpenChange?: (open: boolean) => void
  // VOD only. Present ⇒ the middle of the bar becomes a real seek bar and the
  // LIVE pill comes off; absent ⇒ today's live behavior, unchanged. See the
  // note below on why live has no seek bar.
  timeline?: Timeline | null
  // False while the player has faded the bar out; pauses the LIVE pulse,
  // which otherwise forces a style recalc every frame behind opacity-0.
  visible: boolean
}

/**
 * Apple Music-style glass control bar: transport on the left, stream identity
 * in the middle, utility cluster (Dolby, volume, PiP, fullscreen) on the right.
 *
 * The middle section swaps by transport:
 *  - **Live** — no seek bar. Scrubbing a live channel is meaningless, and
 *    impossible through the ffmpeg proxy; a fake one was rejected. The
 *    timeline shown is the current programme's progress from the EPG.
 *  - **VOD** (`timeline` prop) — a real seek bar. Scrubbing is the whole
 *    point there, and useVodTimeline hides whether that means a native
 *    currentTime seek or restarting ffmpeg at a new offset.
 */
export default function PlayerControls({
  video,
  hls,
  containerRef,
  streamName,
  streamIcon,
  epgChannelId,
  dolby,
  onMenuOpenChange,
  timeline,
  visible
}: Props): React.JSX.Element {
  const [paused, setPaused] = useState(true)
  const [buffering, setBuffering] = useState(false)
  // Seeded from the shared session value (not a hardcoded 1) so the slider
  // doesn't flash "full" before the video element attaches.
  const [volume, setVolume] = useState(getSessionVolume)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [iconBroken, setIconBroken] = useState(false)
  // Drag position while scrubbing, else null. The seek is committed on release
  // rather than on every change event: for a proxied title each commit
  // respawns ffmpeg, so a per-pixel seek would thrash the encoder.
  const [scrubTo, setScrubTo] = useState<number | null>(null)

  // Mirror the media element's state into React so any change — ours, a
  // keyboard shortcut's, or the browser's — updates the bar.
  useEffect(() => {
    if (!video) {
      // Closing the player while a `waiting` event has fired but `playing`
      // never did (stream closed mid-buffer) would otherwise leave
      // `buffering` stuck true forever — the video element that would have
      // cleared it is gone, and this effect's own cleanup only removes
      // listeners, it doesn't reset state.
      const reset = (): void => setBuffering(false)
      reset()
      return undefined
    }
    const sync = (): void => {
      setPaused(video.paused)
      setVolume(video.volume)
      setMuted(video.muted)
    }
    sync()
    const onWaiting = (): void => setBuffering(true)
    const onPlaying = (): void => setBuffering(false)
    video.addEventListener('play', sync)
    video.addEventListener('pause', sync)
    video.addEventListener('volumechange', sync)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onPlaying)
    return () => {
      video.removeEventListener('play', sync)
      video.removeEventListener('pause', sync)
      video.removeEventListener('volumechange', sync)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onPlaying)
    }
  }, [video])

  useEffect(() => {
    const onChange = (): void => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // ── Quality levels + audio tracks (hls.js path only) ──────────────────────
  const [levels, setLevels] = useState<Level[]>([])
  const [currentLevel, setCurrentLevel] = useState(-1)
  const [autoLevel, setAutoLevel] = useState(true)
  const [audioTracks, setAudioTracks] = useState<MediaPlaylist[]>([])
  const [audioTrack, setAudioTrack] = useState(-1)

  useEffect(() => {
    // Reads through optional chaining so the same sync() covers both the
    // hls-present case (registered as its event listener below) and the
    // hls-absent reset — matching the ffmpeg-proxy defaults set by the
    // useState() calls above.
    const sync = (): void => {
      setLevels(hls?.levels ?? [])
      setCurrentLevel(hls?.currentLevel ?? -1)
      setAutoLevel(hls?.autoLevelEnabled ?? true)
      setAudioTracks(hls?.audioTracks ?? [])
      setAudioTrack(hls?.audioTrack ?? -1)
    }
    sync()
    if (!hls) return undefined
    hls.on(Hls.Events.MANIFEST_PARSED, sync)
    hls.on(Hls.Events.LEVELS_UPDATED, sync)
    hls.on(Hls.Events.LEVEL_SWITCHED, sync)
    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, sync)
    hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, sync)
    return () => {
      hls.off(Hls.Events.MANIFEST_PARSED, sync)
      hls.off(Hls.Events.LEVELS_UPDATED, sync)
      hls.off(Hls.Events.LEVEL_SWITCHED, sync)
      hls.off(Hls.Events.AUDIO_TRACKS_UPDATED, sync)
      hls.off(Hls.Events.AUDIO_TRACK_SWITCHED, sync)
    }
  }, [hls])

  // ── Picker menu ────────────────────────────────────────────────────────────
  // Rendered inside the bar (no portal) on purpose: portaled content attaches
  // to document.body, which doesn't paint while the player container is the
  // fullscreen element.
  const [menuOpen, setMenuOpenState] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  const setMenuOpen = useCallback(
    (open: boolean) => {
      setMenuOpenState(open)
      onMenuOpenChange?.(open)
    },
    [onMenuOpenChange]
  )

  useEffect(() => {
    if (!menuOpen) return undefined
    const onPointerDown = (e: PointerEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [menuOpen, setMenuOpen])

  const hasPicker = !!hls && (levels.length > 1 || audioTracks.length > 1)

  const levelLabel = (level: Level): string =>
    level.height ? `${level.height}p` : `${Math.round(level.bitrate / 1000)} kbps`

  // ── Now-airing programme from the guide's cached EPG ──────────────────────
  // The guide (mounted below the player) owns the ['epg', …] query; its exact
  // key isn't reproducible here, so match by prefix and look the channel up
  // in whatever EPG payloads are cached. Re-evaluated on a slow tick —
  // programme progress moves ~1%/min at most — and whenever an EPG query's
  // data lands, so the title shows as soon as the guide loads rather than on
  // the next tick.
  const queryClient = useQueryClient()
  const [nowTs, setNowTs] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNowTs(Math.floor(Date.now() / 1000)), 15_000)
    return () => clearInterval(timer)
  }, [])
  const [epgVersion, setEpgVersion] = useState(0)
  useEffect(
    () =>
      queryClient.getQueryCache().subscribe((event) => {
        if (
          event.type === 'updated' &&
          event.action.type === 'success' &&
          event.query.queryKey[0] === 'epg'
        ) {
          setEpgVersion((v) => v + 1)
        }
      }),
    [queryClient]
  )

  const program = useMemo(() => {
    if (!epgChannelId) return null
    const entries = queryClient.getQueriesData<Record<string, ElectronicProgramGuide[]>>({
      queryKey: ['epg']
    })
    for (const [, data] of entries) {
      const p = data?.[epgChannelId]?.find(
        (prog) => prog.start_timestamp <= nowTs && nowTs < prog.stop_timestamp
      )
      if (p) return p
    }
    return null
    // epgVersion is a change signal only: it re-runs this lookup when EPG data
    // arrives, which the query cache itself can't trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, epgChannelId, nowTs, epgVersion])

  const progressPct = program
    ? Math.min(
        100,
        ((nowTs - program.start_timestamp) / (program.stop_timestamp - program.start_timestamp)) *
          100
      )
    : 0

  // ── Actions ────────────────────────────────────────────────────────────────
  const togglePlay = useCallback(() => {
    if (!video) return
    if (video.paused) video.play().catch(() => {})
    else video.pause()
  }, [video])

  const toggleMute = useCallback(() => {
    if (!video) return
    // Imperative DOM API: sets the <video> element's own muted property,
    // not a React-managed value.
    // eslint-disable-next-line react-hooks/immutability
    video.muted = !video.muted
  }, [video])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      containerRef.current?.requestFullscreen().catch(() => {})
    }
  }, [containerRef])

  const togglePiP = useCallback(() => {
    if (!video || !document.pictureInPictureEnabled) return
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {})
    } else {
      video.requestPictureInPicture().catch(() => {})
    }
  }, [video])

  const skip = useCallback(
    (deltaSeconds: number) => {
      if (!timeline) return
      timeline.seek(timeline.position + deltaSeconds)
    },
    [timeline]
  )

  const commitScrub = useCallback(() => {
    if (scrubTo === null || !timeline) return
    timeline.seek(scrubTo)
    setScrubTo(null)
  }, [scrubTo, timeline])

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  const seekable = !!timeline && timeline.canSeek
  const displayPosition = scrubTo ?? timeline?.position ?? 0
  const seekPct = seekable ? Math.min(100, (displayPosition / timeline.duration) * 100) : 0
  const bufferedPct =
    seekable && timeline.bufferedEnd > 0
      ? Math.min(100, (timeline.bufferedEnd / timeline.duration) * 100)
      : 0

  const iconButton =
    'p-2 md:p-2.5 lg:p-2.5 xl:p-3 2xl:p-3 rounded-full text-on-surface-variant hover:text-foreground hover:bg-surface-container-high transition-colors'

  return (
    <div className="flex items-center gap-2 md:gap-2.5 lg:gap-3 xl:gap-3.5 2xl:gap-4 pl-2 md:pl-2.5 lg:pl-3 xl:pl-3.5 2xl:pl-4 pr-3 md:pr-3.5 lg:pr-4 xl:pr-4.5 2xl:pr-5 py-2 md:py-2.5 lg:py-2.5 xl:py-3 2xl:py-3 min-h-[58px] md:min-h-[68px] lg:min-h-[70px] xl:min-h-[80px] 2xl:min-h-[82px] rounded-[22px] md:rounded-[24px] lg:rounded-[26px] xl:rounded-[28px] 2xl:rounded-[30px] glass-panel">
      {/* Transport. The ±10s skips are VOD-only — there is nothing to skip
          to on a live edge. */}
      {timeline && (
        <button
          onClick={() => skip(-10)}
          disabled={!seekable}
          className={`${iconButton} flex-shrink-0`}
          aria-label="Back 10 seconds"
        >
          <RotateCcw className="size-[18px] md:size-5 lg:size-[22px] xl:size-6 2xl:size-6" />
        </button>
      )}
      <button
        onClick={togglePlay}
        className="p-2.5 md:p-3 lg:p-3 xl:p-3.5 2xl:p-3.5 rounded-full text-foreground hover:bg-surface-container-high transition-colors flex-shrink-0"
        aria-label={paused ? 'Play' : 'Pause'}
      >
        {buffering ? (
          <Loader2 className="size-[22px] md:size-6 lg:size-[26px] xl:size-7 2xl:size-[30px] animate-spin" />
        ) : paused ? (
          <Play className="size-[22px] md:size-6 lg:size-[26px] xl:size-7 2xl:size-[30px] fill-current" />
        ) : (
          <Pause className="size-[22px] md:size-6 lg:size-[26px] xl:size-7 2xl:size-[30px] fill-current" />
        )}
      </button>
      {timeline && (
        <button
          onClick={() => skip(10)}
          disabled={!seekable}
          className={`${iconButton} flex-shrink-0`}
          aria-label="Forward 10 seconds"
        >
          <RotateCw className="size-[18px] md:size-5 lg:size-[22px] xl:size-6 2xl:size-6" />
        </button>
      )}

      {/* Middle section — an empty flex-1 spacer with no stream selected keeps
          the transport button and utility cluster pinned to the ends instead
          of collapsing together. */}
      <div className="flex-1 min-w-0">
        {timeline && (
          <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
            <span className="flex-shrink-0 tabular-nums text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[13px] text-on-surface-variant">
              {formatClock(displayPosition, timeline.duration)}
            </span>

            <div className="relative flex-1 min-w-0 h-4 flex items-center">
              {/* Track + buffered + played, painted behind the real input so
                  the range control keeps its native keyboard and a11y
                  behavior while still showing buffer progress. */}
              <div className="pointer-events-none absolute inset-x-0 h-[4px] md:h-[4px] lg:h-[5px] xl:h-[5px] 2xl:h-[6px] rounded-full bg-foreground/15 overflow-hidden">
                <div className="h-full bg-foreground/25" style={{ width: `${bufferedPct}%` }} />
              </div>
              <div
                className="pointer-events-none absolute left-0 h-[4px] md:h-[4px] lg:h-[5px] xl:h-[5px] 2xl:h-[6px] rounded-full bg-primary"
                style={{ width: `${seekPct}%` }}
              />
              <input
                type="range"
                min={0}
                max={Math.max(1, Math.floor(timeline.duration))}
                step={1}
                value={Math.floor(displayPosition)}
                disabled={!seekable}
                onChange={(e) => setScrubTo(Number(e.target.value))}
                onPointerUp={commitScrub}
                onKeyUp={commitScrub}
                onBlur={commitScrub}
                aria-label="Seek"
                aria-valuetext={`${formatClock(displayPosition, timeline.duration)} of ${formatClock(timeline.duration)}`}
                // The visible track/thumb are the painted divs above; this input
                // is transparent on top of them for pointer and keyboard input.
                // That means it carries no visible focus state of its own, so
                // the ring is drawn on the thumb explicitly — without it the
                // seek bar is the one control a keyboard user can't locate.
                className="relative w-full appearance-none bg-transparent cursor-pointer outline-none disabled:cursor-not-allowed [&::-webkit-slider-runnable-track]:h-[4px] [&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:size-3 md:[&::-webkit-slider-thumb]:size-3 lg:[&::-webkit-slider-thumb]:size-3.5 xl:[&::-webkit-slider-thumb]:size-3.5 2xl:[&::-webkit-slider-thumb]:size-4 [&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-ring focus-visible:[&::-webkit-slider-thumb]:ring-offset-2"
              />
            </div>

            <span className="flex-shrink-0 tabular-nums text-[12px] md:text-[12px] lg:text-[13px] xl:text-[13px] 2xl:text-[13px] text-on-surface-variant">
              {seekable
                ? `-${formatClock(timeline.duration - displayPosition, timeline.duration)}`
                : '--:--'}
            </span>
          </div>
        )}

        {!timeline && (
          <div className="flex items-center gap-3 min-w-0">
            {streamIcon && !iconBroken && (
              <img
                src={streamIcon}
                alt=""
                className="size-9 md:size-10 lg:size-11 xl:size-[46px] 2xl:size-12 rounded-lg object-contain bg-muted flex-shrink-0"
                onError={() => setIconBroken(true)}
              />
            )}
            <div className="flex-1 min-w-0">
              <div className="text-[13px] md:text-[14px] lg:text-[15px] xl:text-[16px] 2xl:text-[17px] font-semibold text-foreground truncate leading-tight">
                {streamName ?? 'Live Stream'}
              </div>
              {program && (
                <div className="text-[12px] md:text-[12px] lg:text-[13px] xl:text-[14px] 2xl:text-[15px] text-on-surface-variant truncate leading-tight mt-0.5">
                  {program.title}
                </div>
              )}
              {program && (
                <div className="mt-1.5 h-[3px] md:h-[3px] lg:h-[4px] xl:h-[4px] 2xl:h-[5px] rounded-full bg-foreground/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-foreground/60"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Utility cluster — gap keeps hover targets apart so the volume
          slider's expand/collapse can't flicker at a shared button edge */}
      <div className="flex items-center gap-1 flex-shrink-0">
        {!timeline && (
          <span className="flex items-center gap-1.5 px-2 text-[11px] md:text-[12px] lg:text-[12px] xl:text-[12px] 2xl:text-[13px] font-bold tracking-[0.08em] text-foreground/90 select-none">
            <span
              className={`size-1.5 md:size-[7px] lg:size-2 xl:size-[9px] 2xl:size-2.5 rounded-full bg-now-line motion-safe:animate-pulse ${visible ? '' : '[animation-play-state:paused]'}`}
            />
            LIVE
          </span>
        )}

        {dolby && (
          // Custom hover/focus tooltip, not the shadcn Tooltip (Radix
          // portals to document.body, which doesn't paint while the player
          // container is fullscreened — same reason the picker menu below
          // is rendered inline instead of portaled).
          <div className="group/dolby relative flex items-center">
            <span
              role="img"
              tabIndex={0}
              className="p-2 text-on-surface-variant rounded-full outline-none"
              aria-label="Dolby audio, converted to stereo for playback"
            >
              <AudioLines className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5" />
            </span>
            <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-48 rounded-xl glass-panel px-3 py-2 text-[11px] leading-snug text-center text-foreground opacity-0 scale-95 transition-all duration-150 group-hover/dolby:opacity-100 group-hover/dolby:scale-100 group-focus-within/dolby:opacity-100 group-focus-within/dolby:scale-100 z-30">
              This channel broadcasts Dolby audio, converted to stereo for playback
            </div>
          </div>
        )}

        {/* Quality + audio-track picker (multi-rendition hls.js streams only) */}
        {hasPicker && (
          <div ref={menuRef} className="relative">
            <button
              ref={menuButtonRef}
              onClick={() => setMenuOpen(!menuOpen)}
              className={iconButton}
              aria-label="Playback settings"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <SlidersHorizontal className="size-[18px] md:size-[19px] lg:size-5 xl:size-[22px] 2xl:size-6" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="Playback settings"
                className="absolute bottom-full right-0 mb-3 w-56 max-h-72 overflow-y-auto rounded-2xl glass-panel p-2 z-30"
              >
                {levels.length > 1 && (
                  <>
                    <div
                      role="presentation"
                      className="px-2.5 pt-1 pb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-on-surface-variant select-none"
                    >
                      Quality
                    </div>
                    <MenuItem
                      label="Auto"
                      note={
                        autoLevel && currentLevel >= 0
                          ? levelLabel(levels[currentLevel])
                          : undefined
                      }
                      selected={autoLevel}
                      onClick={() => {
                        // hls.js's own API for switching quality; not a
                        // React-managed value.
                        // eslint-disable-next-line react-hooks/immutability
                        if (hls) hls.currentLevel = -1
                        setMenuOpen(false)
                      }}
                    />
                    {levels.map((level, i) => (
                      <MenuItem
                        key={i}
                        label={levelLabel(level)}
                        selected={!autoLevel && currentLevel === i}
                        onClick={() => {
                          if (hls) hls.currentLevel = i
                          setMenuOpen(false)
                        }}
                      />
                    ))}
                  </>
                )}
                {levels.length > 1 && audioTracks.length > 1 && (
                  <div className="my-1.5 border-t border-outline-variant" />
                )}
                {audioTracks.length > 1 && (
                  <>
                    <div
                      role="presentation"
                      className="px-2.5 pt-1 pb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-on-surface-variant select-none"
                    >
                      Audio
                    </div>
                    {audioTracks.map((track, i) => (
                      <MenuItem
                        key={i}
                        label={track.name || track.lang || `Track ${i + 1}`}
                        selected={audioTrack === i}
                        onClick={() => {
                          if (hls) hls.audioTrack = i
                          setMenuOpen(false)
                        }}
                      />
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Volume — slider expands on hover */}
        <div className="group/vol flex items-center">
          <button onClick={toggleMute} className={iconButton} aria-label="Toggle mute">
            <VolumeIcon className="size-[18px] md:size-[19px] lg:size-5 xl:size-[22px] 2xl:size-6" />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              if (!video) return
              // Imperative DOM API: these set the <video> element's own
              // properties, not React-managed values; the 'volumechange'
              // listener above mirrors them back into state, and StreamPlayer
              // persists the session volume.
              // eslint-disable-next-line react-hooks/immutability
              video.volume = Number(e.target.value)
              video.muted = false
            }}
            aria-label="Volume"
            // pointer-events-none while collapsed: the native thumb of a
            // zero-width range input still overflows the box and hit-tests
            // several px to the right, so hovering near the PiP button would
            // open the slider, pull the thumb out from under the cursor, and
            // flicker in a collapse/expand loop. Keyboard focus reveals it
            // too (group-focus-within), same pattern as ui/sidebar.tsx, so
            // tabbing to it doesn't land on an invisible control.
            className="w-0 opacity-0 pointer-events-none group-hover/vol:w-20 md:group-hover/vol:w-[88px] lg:group-hover/vol:w-24 xl:group-hover/vol:w-[104px] 2xl:group-hover/vol:w-28 group-hover/vol:opacity-100 group-hover/vol:pointer-events-auto group-focus-within/vol:w-20 md:group-focus-within/vol:w-[88px] lg:group-focus-within/vol:w-24 xl:group-focus-within/vol:w-[104px] 2xl:group-focus-within/vol:w-28 group-focus-within/vol:opacity-100 group-focus-within/vol:pointer-events-auto transition-all duration-200 accent-primary cursor-pointer"
          />
        </div>

        <button onClick={togglePiP} className={iconButton} aria-label="Picture in picture">
          <PictureInPicture2 className="size-[18px] md:size-[19px] lg:size-5 xl:size-[22px] 2xl:size-6" />
        </button>
        <button
          onClick={toggleFullscreen}
          className={iconButton}
          aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {fullscreen ? (
            <Minimize className="size-[18px] md:size-[19px] lg:size-5 xl:size-[22px] 2xl:size-6" />
          ) : (
            <Maximize className="size-[18px] md:size-[19px] lg:size-5 xl:size-[22px] 2xl:size-6" />
          )}
        </button>
      </div>
    </div>
  )
}

function MenuItem({
  label,
  note,
  selected,
  onClick
}: {
  label: string
  note?: string
  selected: boolean
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      role="menuitemradio"
      aria-checked={selected}
      onClick={onClick}
      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[13px] text-left text-foreground hover:bg-surface-container-high transition-colors"
    >
      <span className="truncate">
        {label}
        {note && <span className="ml-1.5 text-[12px] text-on-surface-variant">({note})</span>}
      </span>
      {selected && <Check className="size-[14px] flex-shrink-0 text-primary" />}
    </button>
  )
}

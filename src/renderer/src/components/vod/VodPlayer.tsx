import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RotateCw, X } from 'lucide-react'
import PlayerControls from '@renderer/components/PlayerControls'
import { getSessionVolume, setSessionVolume } from '@renderer/lib/playerSettings'
import { probeMedia, proxyStreamUrl } from '@renderer/lib/mediaProxy'
import { useVodTimeline } from '@renderer/lib/useVodTimeline'

// Remembered per stream URL so reopening a title skips a direct attempt we
// already watched fail. Mirrors StreamPlayer's dolbyStreams set.
const proxiedUrls = new Set<string>()

type Props = {
  /** Upstream movie/episode URL (already credentialed). */
  src: string
  title: string
  /** Runtime from panel metadata. Required for a seek bar on proxied titles. */
  durationSecs?: number
  /** Resume position in seconds. */
  startAtSecs?: number
  /** Caller's verdict from container + audio codec; refined at runtime. */
  initialUseProxy?: boolean
  onClose?: () => void
  /** Fires on pause, on seek, and periodically while playing. */
  onProgress?: (positionSecs: number, durationSecs: number) => void
}

/**
 * VOD playback. Deliberately *not* a mode inside StreamPlayer: that component
 * is live-specific end to end (hls.js config, live-edge buffering, exponential
 * reconnect, BUFFER_CODECS Dolby detection), and none of it applies to a
 * progressive file. What the two share is the control bar and the session
 * volume, both of which are imported rather than duplicated.
 */
export default function VodPlayer({
  src,
  title,
  durationSecs,
  startAtSecs,
  initialUseProxy = false,
  onClose,
  onProgress
}: Props): React.JSX.Element {
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  const [useProxy, setUseProxy] = useState(() => initialUseProxy || proxiedUrls.has(src))
  const [error, setError] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [starting, setStarting] = useState(true)
  // Offset mode only: the second the current ffmpeg child was started at.
  const [seekBase, setSeekBase] = useState(() => Math.max(0, startAtSecs ?? 0))
  // Probed duration, used only when the panel didn't give us one.
  const [probedDuration, setProbedDuration] = useState<number | undefined>(undefined)
  // Bumped by "Try again" to force a reattach even when nothing else changed.
  const [reloadKey, setReloadKey] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  // One id for this player's whole lifetime: every seek reuses it so the proxy
  // kills the previous ffmpeg child instead of stacking encoders.
  const sessionId = useMemo(() => crypto.randomUUID(), [])

  const mode = useProxy ? 'offset' : 'native'
  const knownDuration = durationSecs && durationSecs > 0 ? durationSecs : probedDuration

  const timeline = useVodTimeline({
    video: videoEl,
    mode,
    seekBase,
    onSeekBaseChange: setSeekBase,
    knownDurationSecs: knownDuration
  })

  // A proxied title has no duration of its own (fragmented MP4 over a pipe),
  // so without one from the panel there'd be no seek bar at all. Ask the proxy
  // to ffprobe the upstream as a fallback.
  useEffect(() => {
    if (!useProxy || (durationSecs && durationSecs > 0)) return undefined
    let cancelled = false
    void probeMedia(src).then((probe) => {
      if (!cancelled && probe.durationSecs) setProbedDuration(probe.durationSecs)
    })
    return () => {
      cancelled = true
    }
  }, [src, useProxy, durationSecs])

  // ── Attach ────────────────────────────────────────────────────────────────
  // Ref callback with cleanup (React 19), same pattern as StreamPlayer: it
  // re-runs whenever its dependencies change, tearing the old source down
  // first. In offset mode `offsetSeek` is one of those dependencies, so a seek
  // *is* a reattach — that is the restart-ffmpeg-at-a-new-offset mechanism. In
  // native mode seekBase stays 0 and seeking goes through currentTime, so the
  // source is assigned once.
  const offsetSeek = useProxy ? seekBase : 0

  // Consumed by the first attach only — a later reattach (a seek, a proxy
  // fallback) must never yank the user back to the resume point.
  const pendingResumeRef = useRef(useProxy ? 0 : Math.max(0, startAtSecs ?? 0))

  const attachVideo = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video) return undefined

      setError(null)
      setStarting(true)
      setVideoEl(video)

      video.volume = getSessionVolume()
      const onVolumeChange = (): void => setSessionVolume(video.volume)
      video.addEventListener('volumechange', onVolumeChange)

      // Native mode resumes by seeking once metadata is in; offset mode is
      // already positioned by the proxy's -ss.
      const onLoadedMetadata = (): void => {
        const resumeAt = pendingResumeRef.current
        pendingResumeRef.current = 0
        if (resumeAt > 0 && Number.isFinite(video.duration)) video.currentTime = resumeAt
      }
      video.addEventListener('loadedmetadata', onLoadedMetadata, { once: true })

      video.src = useProxy
        ? proxyStreamUrl(src, { mode: 'vod', t: offsetSeek, session: sessionId })
        : src
      video.play().catch(() => {})

      return () => {
        setVideoEl(null)
        video.removeEventListener('volumechange', onVolumeChange)
        video.removeEventListener('loadedmetadata', onLoadedMetadata)
        video.removeAttribute('src')
        video.load()
      }
    },
    // reloadKey isn't read inside — it's the retry trigger: bumping it gives
    // this ref callback a new identity, so React tears down and reattaches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [src, useProxy, offsetSeek, sessionId, reloadKey]
  )

  const handleError = useCallback(() => {
    // A direct attempt that fails is almost always an unsupported codec inside
    // a nominally fine container — fall through to the proxy once, and
    // remember so the next open skips straight there.
    if (!useProxy) {
      proxiedUrls.add(src)
      setUseProxy(true)
      return
    }
    setError('Unable to play this title. It may be unavailable.')
  }, [src, useProxy])

  // ── Watch progress ────────────────────────────────────────────────────────
  // Reported on a slow tick while playing, and on pause — enough to resume
  // accurately without writing to storage on every frame.
  const progressRef = useRef(onProgress)
  const timelineRef = useRef(timeline)
  useEffect(() => {
    progressRef.current = onProgress
    timelineRef.current = timeline
  }, [onProgress, timeline])

  // A proxied title is an ffmpeg pipe: if ffmpeg dies or the upstream drops
  // for good, the pipe just closes and the <video> sees a clean end of
  // stream, not an error. Ending well short of the known runtime means the
  // stream broke, so say so instead of silently stopping.
  const handleEnded = useCallback(() => {
    if (!useProxy) return
    const { position, duration } = timelineRef.current
    if (duration > 0 && position < duration - 30) {
      setError('Playback was interrupted.')
    }
  }, [useProxy])

  // Resume from where playback stopped rather than from the last seek point.
  const retry = useCallback(() => {
    const { position } = timelineRef.current
    if (useProxy) setSeekBase(Math.floor(position))
    else pendingResumeRef.current = position
    setError(null)
    setReloadKey((key) => key + 1)
  }, [useProxy])

  useEffect(() => {
    if (!playing) return undefined
    const report = (): void => {
      const { position, duration } = timelineRef.current
      if (duration > 0 && position > 0) progressRef.current?.(position, duration)
    }
    const timer = setInterval(report, 10_000)
    return () => {
      clearInterval(timer)
      report()
    }
  }, [playing])

  // ── Controls visibility ───────────────────────────────────────────────────
  const [controlsVisible, setControlsVisible] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setControlsVisible(false), 2500)
  }, [])

  const wake = useCallback(() => {
    setControlsVisible(true)
    scheduleHide()
  }, [scheduleHide])

  useEffect(() => {
    if (playing && !error && !menuOpen) {
      scheduleHide()
    } else if (hideTimer.current) {
      clearTimeout(hideTimer.current)
    }
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [playing, error, menuOpen, scheduleHide])

  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onVideoClick = useCallback(() => {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current)
      clickTimer.current = null
      return
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null
      if (!videoEl) return
      if (videoEl.paused) videoEl.play().catch(() => {})
      else videoEl.pause()
    }, 250)
  }, [videoEl])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else containerRef.current?.requestFullscreen().catch(() => {})
  }, [])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'BUTTON' || tag === 'INPUT') return
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault()
        if (!videoEl) return
        if (videoEl.paused) videoEl.play().catch(() => {})
        else videoEl.pause()
      } else if (e.key === 'm') {
        // Imperative DOM API: sets the <video> element's own muted property,
        // not a React-managed value.
        // eslint-disable-next-line react-hooks/immutability
        if (videoEl) videoEl.muted = !videoEl.muted
      } else if (e.key === 'f') {
        toggleFullscreen()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        timeline.seek(timeline.position - 10)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        timeline.seek(timeline.position + 10)
      }
    },
    [videoEl, toggleFullscreen, timeline]
  )

  const effectivelyVisible = controlsVisible || !playing || error !== null || menuOpen
  const uiVisibility = effectivelyVisible
    ? 'opacity-100 transition-opacity duration-300'
    : 'opacity-0 pointer-events-none transition-opacity duration-300'

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full bg-black overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      style={{ cursor: effectivelyVisible ? undefined : 'none' }}
      onPointerMove={wake}
      onKeyDown={onKeyDown}
      tabIndex={0}
      role="region"
      aria-label={`Playing ${title}`}
    >
      <video
        ref={attachVideo}
        className="h-full w-full object-contain"
        onClick={onVideoClick}
        onDoubleClick={toggleFullscreen}
        onPlaying={() => {
          setPlaying(true)
          setStarting(false)
        }}
        onPause={() => setPlaying(false)}
        onEnded={handleEnded}
        onError={handleError}
      />

      {!error && starting && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex items-center justify-center bg-black/80 px-8 text-center pointer-events-none"
        >
          <p className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] text-white/80 animate-pulse">
            {useProxy ? 'Preparing playback…' : 'Loading…'}
          </p>
        </div>
      )}

      {error && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 md:gap-3 lg:gap-3.5 xl:gap-4 2xl:gap-4 bg-black/80 px-8 text-center"
        >
          <p className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] text-white/80">
            {error}
          </p>
          {/* Theme-invariant white-on-scrim styling, not .glass-panel: this
              sits on the black video scrim, where panel glass would render a
              mid-grey pill with dark ink in light mode. */}
          <button
            onClick={retry}
            className="mt-1 inline-flex items-center gap-1.5 md:gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 md:px-4 md:py-2.5 lg:px-5 lg:py-2.5 text-[13px] md:text-[14px] lg:text-[15px] text-white/90 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <RotateCw className="size-3.5 md:size-4 lg:size-[17px]" />
            Try again
          </button>
        </div>
      )}

      <button
        onClick={onClose}
        aria-label="Close player"
        className={`absolute top-3 right-3 z-20 p-2.5 md:p-2.5 lg:p-3 xl:p-3 2xl:p-3.5 rounded-full glass-panel text-on-surface-variant hover:text-foreground ${uiVisibility}`}
      >
        <X className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5" />
      </button>

      <div
        className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(680px,calc(100%-2rem))] md:w-[min(760px,calc(100%-2rem))] lg:w-[min(840px,calc(100%-2rem))] xl:w-[min(900px,calc(100%-2rem))] 2xl:w-[min(960px,calc(100%-2rem))] ${uiVisibility}`}
      >
        <PlayerControls
          video={videoEl}
          hls={null}
          containerRef={containerRef}
          streamName={title}
          dolby={false}
          timeline={timeline}
          onMenuOpenChange={setMenuOpen}
          visible={effectivelyVisible}
        />
      </div>
    </div>
  )
}

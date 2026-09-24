import Hls from 'hls.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCw, X } from 'lucide-react'
import { getStreamUrl, type Stream } from '@renderer/api/xtream-service'
import {
  getLiveBufferSeconds,
  getSessionVolume,
  setSessionVolume
} from '@renderer/lib/playerSettings'
import PlayerControls from './PlayerControls'

type Props = {
  streamId: number
  stream?: Stream
  onClose?: () => void
  // False for the table view's modal usage, which supplies its own chrome
  // (close/popout buttons) outside this component and renders a persistent
  // control bar elsewhere — the internal X button, internal PlayerControls,
  // and pointer-idle cursor/controls fade are all skipped. Video click-to-
  // play/pause, double-click-fullscreen, and the space/m/f shortcuts stay
  // active either way. Defaults to true (today's inline grid-view behavior).
  chrome?: boolean
  // Externally supplied so the modal can fullscreen the whole guide wrapper
  // (table + bar) instead of just this player's own box — falls back to an
  // internal ref, preserving grid view's behavior exactly.
  containerRef?: React.RefObject<HTMLDivElement | null>
  onVideoElChange?: (video: HTMLVideoElement | null) => void
  onHlsChange?: (hls: Hls | null) => void
  onDolbyChange?: (dolby: boolean) => void
}

// Chromium can't decode Dolby (AC-3/E-AC-3) audio, so hls.js drops those
// audio tracks and the stream plays silent (AC-3 silently, EC-3 with a
// non-fatal error). When that happens we fall back to a local ffmpeg proxy
// (main process) that copies the video and transcodes the audio to stereo
// AAC. The same proxy also rescues audio MSE refuses outright — some
// encoders label HE-AAC as AAC Main in their ADTS headers, which hls.js
// reports as mp4a.40.1 and Chromium won't create a SourceBuffer for, so the
// whole stream fails. Remembered per stream (with why, so only real Dolby
// gets the Dolby badge) so reopening the channel skips the doomed hls.js
// attempt.
const proxiedStreams = new Map<number, 'dolby' | 'codec'>()

function proxiedUrl(url: string): string {
  return `http://127.0.0.1:${window.api.audioProxyPort}/stream?src=${encodeURIComponent(url)}&token=${encodeURIComponent(window.api.audioProxyToken)}`
}

export default function StreamPlayer({
  streamId,
  stream,
  onClose,
  chrome = true,
  containerRef: externalContainerRef,
  onVideoElChange,
  onHlsChange,
  onDolbyChange
}: Props): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [useProxy, setUseProxy] = useState(() => proxiedStreams.has(streamId))
  const [playing, setPlaying] = useState(false)
  // Bumping this re-runs the attach ref callback below, tearing the failed
  // hls instance down and building a fresh one — hls.js can't be revived
  // once a fatal error has destroyed it, so recovery means a full reattach.
  const [reloadKey, setReloadKey] = useState(0)
  // A reattach is in flight (frozen last frame is still on screen until the
  // new stream produces frames), and how many have been tried since the last
  // successful playback — drives the backoff and the overlay's copy. The ref
  // mirrors the state so the countdown effect reads a current value without
  // taking `attempt` as a dependency.
  const [reconnecting, setReconnecting] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const attemptRef = useRef(0)
  const [retryIn, setRetryIn] = useState<number | null>(null)
  // Playback has produced frames at least once — gates the "Converting Dolby
  // audio…" overlay, which must not reappear when the user merely pauses.
  const [started, setStarted] = useState(false)
  // The custom controls drive the media element directly, so the element is
  // lifted into state (set by the ref callback below). The hls instance rides
  // along for the quality/audio-track picker (null on the proxy path).
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  const [hlsInstance, setHlsInstance] = useState<Hls | null>(null)
  const internalContainerRef = useRef<HTMLDivElement>(null)
  const containerRef = externalContainerRef ?? internalContainerRef

  // Ref callback with cleanup (React 19): re-runs whenever streamId/useProxy
  // change, tearing down the previous hls instance before attaching the new one
  // Ref callbacks must return their cleanup synchronously, but the stream URL
  // now requires an IPC round trip to decrypt credentials - so the async
  // attach work runs in an IIFE guarded by `cancelled`, and the synchronous
  // cleanup tears down whatever that IIFE managed to set up before it ran.
  const attachVideo = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video) return undefined

      // Every (re)attach starts from a clean slate — a stale overlay must
      // never sit on top of a stream that is loading again.
      setError(null)
      setVideoEl(video)
      onVideoElChange?.(video)
      video.volume = getSessionVolume()
      const onVolumeChange = (): void => setSessionVolume(video.volume)
      video.addEventListener('volumechange', onVolumeChange)
      // Reports the closure's current useProxy on every (re)attach — this
      // callback ref re-runs on the dolby fallback's setUseProxy(true), so
      // that transition is exactly when the parent needs to hear about it.
      onDolbyChange?.(useProxy && proxiedStreams.get(streamId) === 'dolby')

      let cancelled = false
      let hls: Hls | null = null

      ;(async () => {
        let url: string
        try {
          url = await getStreamUrl(streamId)
        } catch {
          if (!cancelled) setError('Unable to play this stream. It may be offline or unavailable.')
          return
        }
        if (cancelled) return

        if (useProxy) {
          video.src = proxiedUrl(url)
          video.play().catch(() => {})
          return
        }

        if (Hls.isSupported()) {
          const liveBufferSeconds = getLiveBufferSeconds()
          hls = new Hls({
            // Sit this far behind the live edge so a slow or hiccuping panel
            // drains buffer instead of stalling playback. Latency is cheap
            // for IPTV; the value is user-tunable in Settings and clamped in
            // practice by how much history the panel's playlist holds.
            liveSyncDuration: liveBufferSeconds,
            maxBufferLength: Math.max(30, liveBufferSeconds),
            // Live sessions run for hours — don't let already-played media
            // accumulate in the SourceBuffer indefinitely.
            backBufferLength: 30,
            // Xtream panels don't serve LL-HLS part playlists; skip the
            // low-latency machinery entirely.
            lowLatencyMode: false
          })
          setHlsInstance(hls)
          onHlsChange?.(hls)
          // hls.startLoad() only resumes fragment/level loading on an
          // already-parsed manifest — it's a no-op if the manifest itself
          // never loaded, so a fatal error before MANIFEST_PARSED needs a
          // fresh loadSource() to actually retry (video-dev/hls.js#834).
          let manifestParsed = false
          hls.loadSource(url)
          hls.attachMedia(video)
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            manifestParsed = true
            video.play().catch(() => {})
          })
          hls.on(Hls.Events.BUFFER_CODECS, (_event, data) => {
            // The demuxed stream produced no decodable audio track — the codec
            // detection lives here rather than on ERROR because AC-3 is dropped
            // without any error event
            if (!data.audio && hls!.audioTracks.length === 0) {
              proxiedStreams.set(streamId, 'dolby')
              setPlaying(false)
              setUseProxy(true)
            }
          })
          // Fatal network errors (panel 503s, dropped connections) get a few
          // load restarts with backoff before giving up — a transient blip
          // should freeze playback briefly, not kill the player. Both counters
          // reset once fragments flow again so hours-long sessions don't
          // slowly exhaust their retries. Giving up here is no longer the end
          // of the session: it drops into the error state, which schedules a
          // full reattach on a longer backoff (see the auto-reconnect effect).
          let networkRetries = 0
          let mediaRecoveries = 0
          hls.on(Hls.Events.FRAG_BUFFERED, () => {
            networkRetries = 0
            mediaRecoveries = 0
          })
          hls.on(Hls.Events.ERROR, (_event, data) => {
            // Checked before the fatal gate: hls.js raises this non-fatal,
            // then fails fatally moments later once it notices the audio
            // track is gone — by which point the recovery below just loops.
            if (
              data.details === Hls.ErrorDetails.BUFFER_ADD_CODEC_ERROR &&
              data.sourceBufferName === 'audio'
            ) {
              window.api
                .reportRendererError(`Unsupported audio codec, using audio proxy: ${data.mimeType}`)
                .catch(() => {})
              proxiedStreams.set(streamId, 'codec')
              setPlaying(false)
              setUseProxy(true)
              return
            }
            if (!data.fatal) return
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 2) {
              // A second fatal media error with no fragment buffered in
              // between means the first recovery didn't take — escalate with
              // swapAudioCodec (hls.js's documented next step) before falling
              // through to a full reattach.
              mediaRecoveries++
              if (mediaRecoveries === 2) hls!.swapAudioCodec()
              hls!.recoverMediaError()
            } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
              networkRetries++
              setTimeout(() => {
                if (cancelled) return
                if (manifestParsed) hls?.startLoad()
                else hls?.loadSource(url)
              }, 1000 * networkRetries)
            } else {
              setError('Unable to play this stream. It may be offline or unavailable.')
              // Drop the reference along with the instance — the controls'
              // quality/audio picker must not read a destroyed hls while the
              // error overlay counts down to a reattach.
              setHlsInstance(null)
              onHlsChange?.(null)
              hls!.destroy()
            }
          })
          return
        }

        // Safari-style built-in HLS support, in case MSE is unavailable
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = url
          return
        }

        setError('HLS playback is not supported in this environment.')
      })()

      return () => {
        cancelled = true
        setVideoEl(null)
        setHlsInstance(null)
        onVideoElChange?.(null)
        onHlsChange?.(null)
        video.removeEventListener('volumechange', onVolumeChange)
        hls?.destroy()
        video.removeAttribute('src')
        video.load()
      }
    },
    // onVideoElChange/onHlsChange/onDolbyChange intentionally excluded: this
    // ref callback should only re-run (tearing down and rebuilding hls) when
    // the stream itself changes, not whenever the parent re-renders with a
    // fresh callback identity. Each (re)attach still reports through
    // whatever the props currently are via closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [streamId, useProxy, reloadKey]
  )

  // ── Reconnect ───────────────────────────────────────────────────────────
  // Live channels drop for all sorts of transient reasons (the panel recycles
  // the session, a CDN edge goes away, the connection blips) and usually come
  // back on their own a moment later. Rather than stranding the player on an
  // error, rebuild it from scratch on a capped exponential backoff — and let
  // the user skip the wait.
  const retryNow = useCallback(() => {
    attemptRef.current += 1
    setAttempt(attemptRef.current)
    setError(null)
    setRetryIn(null)
    setReconnecting(true)
    setReloadKey((k) => k + 1)
  }, [])

  useEffect(() => {
    if (!error) return undefined
    // 5s, 10s, 20s, then every 30s for as long as the channel stays down.
    let left = Math.min(5 * 2 ** attemptRef.current, 30)
    setRetryIn(left)
    const tick = setInterval(() => {
      left -= 1
      if (left > 0) {
        setRetryIn(left)
        return
      }
      clearInterval(tick)
      retryNow()
    }, 1000)
    return () => clearInterval(tick)
  }, [error, retryNow])

  // ── Controls visibility ─────────────────────────────────────────────────
  // The glass UI (bottom bar + close button) fades after 2s of pointer idle
  // while playing, and stays up whenever paused or errored.
  const [controlsVisible, setControlsVisible] = useState(true)
  // The bar's quality/audio menu holds the controls visible while open —
  // reading a menu involves no mouse movement, which would otherwise fade it.
  const [menuOpen, setMenuOpen] = useState(false)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setControlsVisible(false), 2000)
  }, [])

  const wake = useCallback(() => {
    setControlsVisible(true)
    scheduleHide()
  }, [scheduleHide])

  // Only manages the fade-out timer here — forcing controls visible while
  // paused/errored/menu-open is handled at render time below (see
  // `effectivelyVisible`) instead of a synchronous setState in this effect,
  // so a pause doesn't need an extra render just to flip controlsVisible.
  useEffect(() => {
    // No internal chrome to fade when a parent supplies its own (the modal
    // usage) — skip scheduling entirely rather than fade nothing.
    if (!chrome) return undefined
    if (playing && !error && !menuOpen) {
      scheduleHide()
    } else if (hideTimer.current) {
      clearTimeout(hideTimer.current)
    }
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current)
    }
  }, [chrome, playing, error, menuOpen, scheduleHide])

  // Single click toggles play/pause, debounced so it doesn't also fire on the
  // first half of a double click; double click toggles fullscreen (on the
  // container, so the glass overlays keep rendering in fullscreen).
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
  }, [containerRef])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Don't double-handle keys meant for the bar's own controls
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
      }
    },
    [videoEl, toggleFullscreen]
  )

  // Forced visible whenever paused/errored/menu-open, regardless of the raw
  // fade-timer state — see the effect above.
  const effectivelyVisible = controlsVisible || !playing || error !== null || menuOpen

  const uiVisibility = effectivelyVisible
    ? 'opacity-100 transition-opacity duration-300'
    : 'opacity-0 pointer-events-none transition-opacity duration-300'

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full bg-black overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      style={{ cursor: chrome && !effectivelyVisible ? 'none' : undefined }}
      onPointerMove={chrome ? wake : undefined}
      onKeyDown={onKeyDown}
      tabIndex={0}
      role="region"
      aria-label="Video player"
    >
      <video
        ref={attachVideo}
        className="h-full w-full object-contain"
        autoPlay
        onClick={onVideoClick}
        onDoubleClick={toggleFullscreen}
        onPlaying={() => {
          setPlaying(true)
          setStarted(true)
          // Frames are flowing again — forget the backoff so the next drop,
          // hours from now, retries promptly instead of at the 30s ceiling.
          setReconnecting(false)
          attemptRef.current = 0
          setAttempt(0)
        }}
        onPause={() => setPlaying(false)}
        onError={() => {
          if (useProxy) setError('Unable to play this stream. It may be offline or unavailable.')
        }}
      />

      {!error && !reconnecting && useProxy && !started && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex items-center justify-center bg-black/80 px-8 text-center pointer-events-none"
        >
          <p className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] text-white/80 animate-pulse">
            {proxiedStreams.get(streamId) === 'dolby'
              ? 'Converting Dolby audio…'
              : 'Converting audio…'}
          </p>
        </div>
      )}
      {!error && reconnecting && !playing && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 flex items-center justify-center bg-black/80 px-8 text-center pointer-events-none"
        >
          <p className="text-[14px] md:text-[15px] lg:text-[16px] xl:text-[17px] 2xl:text-[18px] text-white/80 animate-pulse">
            Reconnecting…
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
          {/* The countdown re-renders every second; inside the polite region
              above it would re-announce the whole error on every tick, so it
              opts out — the Retry button is the accessible path either way. */}
          <p
            aria-live="off"
            className="text-[13px] md:text-[13px] lg:text-[14px] xl:text-[15px] 2xl:text-[15px] text-white/50"
          >
            {retryIn === null
              ? 'Reconnecting…'
              : `Retrying in ${retryIn}s${attempt > 0 ? ` · attempt ${attempt + 1}` : ''}`}
          </p>
          {/* Theme-invariant white-on-scrim styling, not .glass-panel: this
              sits on the black video scrim, where panel glass would render a
              mid-grey pill with dark ink in light mode (see DESIGN.md's video
              scrim exception). */}
          <button
            onClick={retryNow}
            className="mt-1 inline-flex items-center gap-1.5 md:gap-2 lg:gap-2 xl:gap-2.5 2xl:gap-2.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 md:px-4 md:py-2.5 lg:px-5 lg:py-2.5 xl:px-5 xl:py-3 2xl:px-6 2xl:py-3 text-[13px] md:text-[14px] lg:text-[15px] xl:text-[15px] 2xl:text-[16px] text-white/90 transition-colors hover:bg-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <RotateCw className="size-3.5 md:size-4 lg:size-[17px] xl:size-[18px] 2xl:size-5" />
            Retry now
          </button>
        </div>
      )}

      {/* Floating glass close button — the modal usage (chrome=false)
          supplies its own close/popout buttons outside this component. */}
      {chrome && (
        <button
          onClick={onClose}
          aria-label="Close player"
          className={`absolute top-3 right-3 z-20 p-2.5 md:p-2.5 lg:p-3 xl:p-3 2xl:p-3.5 rounded-full glass-panel text-on-surface-variant hover:text-foreground ${uiVisibility}`}
        >
          <X className="size-4 md:size-[17px] lg:size-[18px] xl:size-[19px] 2xl:size-5" />
        </button>
      )}

      {/* Apple Music-style glass control bar — the modal usage renders this
          persistently outside the modal instead (see PlayerGuideSplit). */}
      {chrome && (
        <div
          className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(680px,calc(100%-2rem))] md:w-[min(760px,calc(100%-2rem))] lg:w-[min(840px,calc(100%-2rem))] xl:w-[min(900px,calc(100%-2rem))] 2xl:w-[min(960px,calc(100%-2rem))] ${uiVisibility}`}
        >
          <PlayerControls
            video={videoEl}
            hls={hlsInstance}
            containerRef={containerRef}
            streamName={stream?.name}
            streamIcon={stream?.stream_icon}
            epgChannelId={stream?.epg_channel_id}
            dolby={useProxy && proxiedStreams.get(streamId) === 'dolby'}
            hasStream
            onMenuOpenChange={setMenuOpen}
          />
        </div>
      )}
    </div>
  )
}

import Hls from 'hls.js'
import { useCallback, useState } from 'react'
import { X, TvMinimalPlay, AudioLines } from 'lucide-react'
import { getStreamUrl } from '@renderer/api/xtream-service'
import { getLiveBufferSeconds } from '@renderer/lib/playerSettings'

type Props = {
  streamId: number
  streamName?: string
  onClose: () => void
}

// Chromium can't decode Dolby (AC-3/E-AC-3) audio, so hls.js drops those
// audio tracks and the stream plays silent (AC-3 silently, EC-3 with a
// non-fatal error). When that happens we fall back to a local ffmpeg proxy
// (main process) that copies the video and transcodes the audio to stereo
// AAC. Remembered per stream so reopening the channel skips the doomed
// hls.js attempt.
const dolbyStreams = new Set<number>()

function proxiedUrl(url: string): string {
  return `http://127.0.0.1:${window.api.audioProxyPort}/stream?src=${encodeURIComponent(url)}`
}

// `<StreamPlayer>` remounts on every channel switch (see the `key={selectedStream}`
// in PlayerGuideSplit), which would otherwise reset the native <video> volume
// back to full each time. Kept as a module-level value seeded from the last
// persisted setting so it survives both stream switches and app relaunches.
let sessionVolume = window.api.initialSettings.volume
let persistVolumeTimer: ReturnType<typeof setTimeout> | null = null

function rememberVolume(volume: number): void {
  sessionVolume = volume
  if (persistVolumeTimer) clearTimeout(persistVolumeTimer)
  persistVolumeTimer = setTimeout(() => {
    window.api.updateSettings({ volume })
  }, 300)
}

export default function StreamPlayer({ streamId, streamName, onClose }: Props): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [useProxy, setUseProxy] = useState(() => dolbyStreams.has(streamId))
  const [playing, setPlaying] = useState(false)

  // Ref callback with cleanup (React 19): re-runs whenever streamId/useProxy
  // change, tearing down the previous hls instance before attaching the new one
  // Ref callbacks must return their cleanup synchronously, but the stream URL
  // now requires an IPC round trip to decrypt credentials - so the async
  // attach work runs in an IIFE guarded by `cancelled`, and the synchronous
  // cleanup tears down whatever that IIFE managed to set up before it ran.
  const attachVideo = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video) return undefined

      video.volume = sessionVolume
      const onVolumeChange = (): void => rememberVolume(video.volume)
      video.addEventListener('volumechange', onVolumeChange)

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
          hls.loadSource(url)
          hls.attachMedia(video)
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            video.play().catch(() => {})
          })
          hls.on(Hls.Events.BUFFER_CODECS, (_event, data) => {
            // The demuxed stream produced no decodable audio track — the codec
            // detection lives here rather than on ERROR because AC-3 is dropped
            // without any error event
            if (!data.audio && hls!.audioTracks.length === 0) {
              dolbyStreams.add(streamId)
              setPlaying(false)
              setUseProxy(true)
            }
          })
          // Fatal network errors (panel 503s, dropped connections) get a few
          // load restarts with backoff before giving up — a transient blip
          // should freeze playback briefly, not kill the player. The counter
          // resets once fragments flow again so hours-long sessions don't
          // slowly exhaust their retries.
          let networkRetries = 0
          hls.on(Hls.Events.FRAG_BUFFERED, () => {
            networkRetries = 0
          })
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (!data.fatal) return
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls!.recoverMediaError()
            } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
              networkRetries++
              setTimeout(() => {
                if (!cancelled) hls?.startLoad()
              }, 1000 * networkRetries)
            } else {
              setError('Unable to play this stream. It may be offline or unavailable.')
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
        video.removeEventListener('volumechange', onVolumeChange)
        hls?.destroy()
        video.removeAttribute('src')
        video.load()
      }
    },
    [streamId, useProxy]
  )

  return (
    <div className="h-full flex flex-col bg-surface-container-lowest border-b border-outline-variant overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-outline-variant flex-shrink-0">
        <div className="flex items-center gap-2 text-[14px] font-semibold text-foreground truncate">
          <TvMinimalPlay size={16} className="text-primary flex-shrink-0" />
          {streamName ?? 'Live Stream'}
        </div>
        <div className="flex items-center gap-3">
          {useProxy && (
            <span
              className="flex items-center gap-1.5 text-[11px] text-on-surface-variant"
              title="This channel broadcasts Dolby audio, which is converted to stereo for playback"
            >
              <AudioLines size={13} />
              Dolby → stereo
            </span>
          )}
          <button
            onClick={onClose}
            className="p-1 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-foreground transition-colors"
            aria-label="Close player"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 bg-black">
        <video
          ref={attachVideo}
          className="h-full w-full object-contain"
          controls
          autoPlay
          onPlaying={() => setPlaying(true)}
          onError={() => {
            if (useProxy) setError('Unable to play this stream. It may be offline or unavailable.')
          }}
        />
        {!error && useProxy && !playing && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 px-8 text-center pointer-events-none">
            <p className="text-[14px] text-white/80 animate-pulse">Converting Dolby audio…</p>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 px-8 text-center">
            <p className="text-[14px] text-white/80">{error}</p>
          </div>
        )}
      </div>
    </div>
  )
}

import Hls from 'hls.js'
import { useCallback, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X, TvMinimalPlay, AudioLines } from 'lucide-react'
import { getStreamUrl } from '@renderer/api/xtream-service'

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

export default function StreamPlayer({ streamId, streamName, onClose }: Props): React.JSX.Element {
  const [error, setError] = useState<string | null>(null)
  const [useProxy, setUseProxy] = useState(() => dolbyStreams.has(streamId))
  const [playing, setPlaying] = useState(false)

  // Ref callback with cleanup (React 19) instead of an effect: Radix's Portal
  // mounts the dialog content a render after open, so an effect + plain ref
  // fires while the element is still null and never re-runs.
  const attachVideo = useCallback(
    (video: HTMLVideoElement | null) => {
      if (!video) return undefined

      const url = getStreamUrl(streamId)

      if (useProxy) {
        video.src = proxiedUrl(url)
        video.play().catch(() => {})
        return () => {
          video.removeAttribute('src')
          video.load()
        }
      }

      if (Hls.isSupported()) {
        const hls = new Hls()
        hls.loadSource(url)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          video.play().catch(() => {})
        })
        hls.on(Hls.Events.BUFFER_CODECS, (_event, data) => {
          // The demuxed stream produced no decodable audio track — the codec
          // detection lives here rather than on ERROR because AC-3 is dropped
          // without any error event
          if (!data.audio && hls.audioTracks.length === 0) {
            dolbyStreams.add(streamId)
            setPlaying(false)
            setUseProxy(true)
          }
        })
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError()
          } else {
            setError('Unable to play this stream. It may be offline or unavailable.')
            hls.destroy()
          }
        })
        return () => hls.destroy()
      }

      // Safari-style built-in HLS support, in case MSE is unavailable
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url
        return () => {
          video.removeAttribute('src')
          video.load()
        }
      }

      setError('HLS playback is not supported in this environment.')
      return undefined
    },
    [streamId, useProxy]
  )

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-50 w-[min(1100px,90vw)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-xl overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-outline-variant">
            <Dialog.Title className="flex items-center gap-2 text-[14px] font-semibold text-foreground truncate">
              <TvMinimalPlay size={16} className="text-primary flex-shrink-0" />
              {streamName ?? 'Live Stream'}
            </Dialog.Title>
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
              <Dialog.Close
                className="p-1 rounded text-on-surface-variant hover:bg-surface-container-high hover:text-foreground transition-colors"
                aria-label="Close player"
              >
                <X size={18} />
              </Dialog.Close>
            </div>
          </div>

          <div className="relative aspect-video bg-black">
            <video
              ref={attachVideo}
              className="h-full w-full"
              controls
              autoPlay
              onPlaying={() => setPlaying(true)}
              onError={() => {
                if (useProxy)
                  setError('Unable to play this stream. It may be offline or unavailable.')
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

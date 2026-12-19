// Renderer-side addressing for the main process's local ffmpeg proxy
// (src/main/mediaProxy.ts). Both players build URLs through here so the
// token/port plumbing lives in one place.

// Containers and codecs Chromium can play from a plain <video src>. Anything
// else has to go through the ffmpeg proxy — most of an Xtream library, in
// practice, since .mkv is the common case and Chromium can't demux Matroska
// at all.
const DIRECT_PLAY_CONTAINERS = new Set(['mp4', 'm4v', 'mov'])
// AC-3/E-AC-3/DTS inside an MP4 plays *silently* in Chromium with no error
// event — the same trap the live path hits. There's no hls.js on the VOD path
// to raise BUFFER_CODECS, so the panel's ffprobe metadata is the only
// detection mechanism available before playback starts.
const UNPLAYABLE_AUDIO = new Set(['ac3', 'eac3', 'ec-3', 'dts', 'truehd'])

/** Whether a title has to be remuxed rather than handed straight to <video>. */
export function needsProxy(containerExtension?: string, audioCodec?: string | null): boolean {
  const container = (containerExtension ?? '').toLowerCase()
  if (!DIRECT_PLAY_CONTAINERS.has(container)) return true
  return !!audioCodec && UNPLAYABLE_AUDIO.has(audioCodec.toLowerCase())
}

export type MediaProbe = {
  videoCodec: string | null
  audioCodec: string | null
  durationSecs: number | null
  hdr?: boolean
}

type StreamOptions = {
  /** VOD enables input seeking and drops the live-only reconnect flag. */
  mode?: 'vod'
  /** Start offset in seconds. VOD only — the proxy ignores it otherwise. */
  t?: number
  /**
   * Stable per-playback id. A new request with the same session kills the
   * previous ffmpeg child, which is what keeps scrubbing from piling up
   * encoders — always pass one for VOD.
   */
  session?: string
  /**
   * Live only: the video codec as hls.js reported it (RFC 6381, e.g.
   * `hvc1.2.4.L120.B0`), when known. Lets the proxy skip its ffprobe pass,
   * which otherwise delays playback start.
   */
  videoCodec?: string
}

// hls.js reports codecs as RFC 6381 strings: `hvc1.…` / `hev1.…` for HEVC.
export const HEVC_CODEC = /^(hvc1|hev1)/
// What HEVC IPTV channels almost always are (Main 10) — stands in when the
// stream's own codec string is unknown.
const HEVC_MAIN10 = 'hvc1.2.4.L120.B0'

/**
 * Whether this Chromium can decode a video codec through MSE. Chromium decodes
 * HEVC only through an OS decoder (macOS, Windows) and has no software
 * fallback, so on Linux this is false for every HEVC profile.
 */
export function canDecodeVideo(codec: string): boolean {
  return MediaSource.isTypeSupported(`video/mp4; codecs="${codec}"`)
}

function proxyBase(path: string): URL {
  const url = new URL(`http://127.0.0.1:${window.api.mediaProxyPort}${path}`)
  url.searchParams.set('token', window.api.mediaProxyToken)
  return url
}

export function proxyStreamUrl(src: string, options: StreamOptions = {}): string {
  const url = proxyBase('/stream')
  url.searchParams.set('src', src)
  if (options.mode) url.searchParams.set('mode', options.mode)
  if (options.t && options.t > 0) url.searchParams.set('t', String(Math.floor(options.t)))
  if (options.session) url.searchParams.set('session', options.session)
  const { videoCodec } = options
  const hevc = videoCodec === undefined ? undefined : HEVC_CODEC.test(videoCodec)
  if (hevc !== undefined) url.searchParams.set('hevc', hevc ? '1' : '0')
  // Whether this build could decode HEVC if the proxy just copied it — when
  // it can't, the proxy re-encodes HEVC to H.264 instead.
  url.searchParams.set(
    'hevcok',
    canDecodeVideo(hevc && videoCodec ? videoCodec : HEVC_MAIN10) ? '1' : '0'
  )
  return url.toString()
}

/**
 * ffprobe the upstream through the proxy. Used as the duration fallback when
 * the panel's `get_vod_info` doesn't carry `duration_secs`, and to identify an
 * audio codec Chromium would play silently. Resolves null-filled on failure —
 * callers treat it as "unknown", never as an error.
 */
export async function probeMedia(src: string): Promise<MediaProbe> {
  const url = proxyBase('/probe')
  url.searchParams.set('src', src)
  try {
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(String(response.status))
    return (await response.json()) as MediaProbe
  } catch {
    return { videoCodec: null, audioCodec: null, durationSecs: null }
  }
}

import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { availableParallelism } from 'os'
import { randomBytes } from 'crypto'
import { spawn, execFileSync, type ChildProcess } from 'child_process'
import ffmpegStatic from 'ffmpeg-static'
import {
  buildArgs,
  parseProbe,
  parseUpstream,
  PROTOCOL_WHITELIST,
  userAgentArgs,
  SOFTWARE_ENCODER,
  transcodesVideo,
  type MediaProbe,
  type VideoEncoder
} from './ffmpegArgs'
import { logError } from './logger'
import { describeEncoder, detectVideoEncoder } from './videoEncoder'

// ffmpeg-static resolves inside app.asar when packaged, but binaries can only
// run from the unpacked copy (see asarUnpack in electron-builder.yml)
const bundledFfmpegPath = (ffmpegStatic as string).replace('app.asar', 'app.asar.unpacked')

// On Linux, ffmpeg-static's statically-linked binary can segfault during
// hostname resolution (glibc/NSS ABI mismatch) on distros with a newer glibc
// than the binary was built against. A dynamically-linked system ffmpeg
// doesn't have that problem, so prefer it when available.
function resolveFfmpegPath(): string {
  if (process.platform !== 'linux') return bundledFfmpegPath
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' })
    return 'ffmpeg'
  } catch {
    return bundledFfmpegPath
  }
}

const ffmpegPath = resolveFfmpegPath()

// Tone mapping needs zscale, which only exists in ffmpeg builds with libzimg
// — and on Linux ffmpegPath may be whatever the distro ships. Washed-out
// video beats a failed transcode, so check once and skip tone mapping when
// the filters aren't there.
let tonemapSupport: boolean | null = null
function supportsTonemap(): boolean {
  if (tonemapSupport === null) {
    try {
      const filters = execFileSync(ffmpegPath, ['-hide_banner', '-filters'], {
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024
      })
      tonemapSupport = /\bzscale\b/.test(filters) && /\btonemap\b/.test(filters)
    } catch {
      tonemapSupport = false
    }
  }
  return tonemapSupport
}

// -readrate_catchup arrived in FFmpeg 8.0 — the system ffmpeg may have it,
// the bundled ffmpeg-static 7.0 doesn't, and passing an unknown option fails
// the spawn outright.
let readrateCatchupSupport: boolean | null = null
function supportsReadrateCatchup(): boolean {
  if (readrateCatchupSupport === null) {
    try {
      const help = execFileSync(ffmpegPath, ['-hide_banner', '-h', 'long'], {
        encoding: 'utf8',
        maxBuffer: 8 * 1024 * 1024
      })
      readrateCatchupSupport = /-readrate_catchup\b/.test(help)
    } catch {
      readrateCatchupSupport = false
    }
  }
  return readrateCatchupSupport
}

// Caps the short full-speed burst at the start of a paced VOD transcode (see
// VOD_PACING_BURST_SECS). Half the cores keeps that burst from pinning the
// whole CPU; the floor of 4 keeps small machines at their old thread count,
// where a cap could push an HDR tone-map + encode below real time.
const VOD_TRANSCODE_THREADS = Math.max(4, Math.floor(availableParallelism() / 2))

// A hardware encoder that keeps failing (driver update, GPU gone after a
// suspend) is dropped for the rest of the session rather than costing every
// play and seek a failed spawn first. Reset by any hardware run that works.
const HARDWARE_FAILURE_LIMIT = 3
let hardwareFailures = 0

let server: Server | null = null
const children = new Set<ChildProcess>()
// VOD seeking restarts ffmpeg at a new offset rather than byte-seeking (see
// the `t` param below), so without this a few scrubs would leave a pile of
// orphaned encoders and trip MAX_CONCURRENT_PROXIES. One live child per
// session; starting a new one kills its predecessor.
const sessions = new Map<string, ChildProcess>()

// Keys are full credentialed stream URLs, so bound the cache rather than let
// it grow for the life of the process (insertion order ≈ oldest first).
const PROBE_CACHE_MAX = 100
const probeCache = new Map<string, MediaProbe>()
// Starting a proxied VOD title asks for the same URL's probe twice at once
// (the renderer's /probe for duration, and /stream itself). Share one ffmpeg
// run: Xtream accounts are connection-capped, so every extra upstream
// connection can push the real stream over the limit.
const inFlightProbes = new Map<string, Promise<MediaProbe>>()

// The server binds to 127.0.0.1 only, but that still means any other local
// process (or a web page's <video src>, since cross-origin media GETs aren't
// blocked by CORS) could otherwise hit it and make this app spawn ffmpeg
// against an arbitrary URL. A per-launch random token — known only to this
// app's own renderer via preload's contextBridge — closes that off. Never
// persisted, so it also can't be replayed across relaunches.
const authToken = randomBytes(16).toString('hex')

export function getMediaProxyToken(): string {
  return authToken
}

// A desktop session only ever plays one or two streams at a time; this just
// bounds how many concurrent ffmpeg children an unauthenticated-looking
// flood of requests (or a runaway retry loop) could spawn.
const MAX_CONCURRENT_PROXIES = 6

/**
 * Local ffmpeg remuxing proxy, serving two jobs:
 *
 *  - **Live** (`mode` absent): Chromium can't decode Dolby (AC-3/E-AC-3), so
 *    those channels play silent. Video is copied, audio transcoded to stereo
 *    AAC, muxed as fragmented MP4 the <video> element can play directly.
 *    The same path rescues HEVC video where this Chromium has no decoder for
 *    it (Linux): the renderer sends `hevcok=0` and the video is re-encoded to
 *    H.264 instead of copied, tone-mapped to SDR when the source is HDR.
 *  - **VOD** (`mode=vod`): Chromium can't demux Matroska at all, and Xtream
 *    libraries are heavily .mkv. Same remux, plus `t` (start offset) and
 *    `session` (supersede the previous child) so the renderer can seek by
 *    restarting the stream at a new offset.
 *
 * Fragmented MP4 has no Content-Length and reports `duration === Infinity`, so
 * the renderer drives a virtual timeline over this — see useVodTimeline.ts.
 */

async function probeMedia(url: string): Promise<MediaProbe> {
  const cached = probeCache.get(url)
  if (cached) return cached

  let pending = inFlightProbes.get(url)
  if (!pending) {
    pending = runProbe(url).finally(() => inFlightProbes.delete(url))
    inFlightProbes.set(url, pending)
  }
  return pending
}

async function runProbe(url: string): Promise<MediaProbe> {
  const probe = await new Promise<MediaProbe>((resolve) => {
    // Cap ffmpeg's stream analysis (bytes / microseconds) — the defaults can
    // chew through many seconds of a live stream before printing stream info,
    // and this probe gates playback start.
    const child = spawn(
      ffmpegPath,
      [
        '-hide_banner',
        '-probesize',
        '5000000',
        '-analyzeduration',
        '5000000',
        ...userAgentArgs(upstreamUserAgent),
        ...PROTOCOL_WHITELIST,
        '-i',
        url
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    )
    children.add(child)

    let stderr = ''
    let settled = false
    const timer = setTimeout(() => child.kill('SIGKILL'), 20000)
    const finish = (): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(parseProbe(stderr))
    }

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
      // ffmpeg prints this once the whole input block (duration + every
      // stream) is out. Waiting for it rather than for the first `Video:`
      // line is what makes the audio codec and duration available too.
      if (stderr.includes('At least one output file must be specified')) {
        finish()
        child.kill('SIGKILL')
      }
    })
    child.on('error', finish)
    child.on('close', () => {
      children.delete(child)
      finish()
    })
  })

  probeCache.set(url, probe)
  if (probeCache.size > PROBE_CACHE_MAX) {
    probeCache.delete(probeCache.keys().next().value!)
  }
  return probe
}

// The app's own (Chromium) user agent, sent on every upstream fetch — see
// BuildOptions.userAgent. Set by startMediaProxy.
let upstreamUserAgent: string | undefined

export async function startMediaProxy(userAgent?: string): Promise<number> {
  upstreamUserAgent = userAgent
  // A handful of one-second test encodes, off the startup path — the first
  // VOD transcode awaits the result.
  void detectVideoEncoder(ffmpegPath)

  server = createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (reqUrl.searchParams.get('token') !== authToken) {
      res.writeHead(403).end()
      return
    }

    if (reqUrl.pathname === '/probe') {
      const upstream = parseUpstream(reqUrl.searchParams.get('src'))
      if (!upstream) {
        res.writeHead(400).end()
        return
      }
      const probe = await probeMedia(upstream.href)
      if (res.writableEnded || req.destroyed) return
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(probe))
      return
    }

    if (reqUrl.pathname !== '/stream') {
      res.writeHead(404).end()
      return
    }

    const upstream = parseUpstream(reqUrl.searchParams.get('src'))
    if (!upstream) {
      res.writeHead(400).end()
      return
    }

    const isVod = reqUrl.searchParams.get('mode') === 'vod'
    const sessionId = reqUrl.searchParams.get('session')
    const startSeconds = Math.max(0, Number(reqUrl.searchParams.get('t') ?? '0') || 0)

    // Supersede this session's previous child before the concurrency check —
    // a seek must never be rejected because the stream it replaces is still
    // counted.
    if (sessionId) {
      const previous = sessions.get(sessionId)
      if (previous) {
        sessions.delete(sessionId)
        children.delete(previous)
        previous.kill('SIGKILL')
      }
    }

    if (children.size >= MAX_CONCURRENT_PROXIES) {
      res.writeHead(503).end()
      return
    }

    // Live: the renderer usually already knows the video codec from hls.js's
    // BUFFER_CODECS (the same event that detected the unplayable audio), so it
    // passes `hevc=1|0` and the probe — an extra upstream connection that
    // gates playback start by a few seconds — is skipped. Live never copies
    // audio, so the video codec is all the probe would have been used for.
    // VOD always probes: its audio copy/transcode decision needs the codec.
    // HEVC the client can't decode probes too, because the re-encode needs to
    // know whether the source is HDR (hls.js's codec string doesn't say).
    // Paying for it there is fair: every frame is about to be re-encoded.
    const hevcHint = reqUrl.searchParams.get('hevc')
    const clientPlaysHevc = reqUrl.searchParams.get('hevcok') !== '0'
    const hinted: MediaProbe | null =
      !isVod && hevcHint !== null
        ? { videoCodec: hevcHint === '1' ? 'hevc' : null, audioCodec: null, durationSecs: null }
        : null
    let probe: MediaProbe
    if (hinted && (hinted.videoCodec !== 'hevc' || clientPlaysHevc)) {
      probe = hinted
    } else {
      probe = await probeMedia(upstream.href)
      // A failed probe must not undo what hls.js already saw demuxed.
      if (hinted) probe = { ...probe, videoCodec: hinted.videoCodec }
    }
    if (res.writableEnded || req.destroyed) return

    const reencodeHevc = probe.videoCodec === 'hevc' && !clientPlaysHevc
    const options = {
      clientPlaysHevc,
      tonemap: reencodeHevc && probe.hdr ? supportsTonemap() : false,
      // Only consulted by VOD video transcodes; checking is a one-time spawn.
      readrateCatchup: isVod ? supportsReadrateCatchup() : false,
      threads: VOD_TRANSCODE_THREADS,
      userAgent: upstreamUserAgent
    }
    // Detection was started with the proxy, so this only waits if a VOD
    // transcode is requested within the first second or so of launch.
    const useHardware =
      isVod && transcodesVideo(probe, clientPlaysHevc) && hardwareFailures < HARDWARE_FAILURE_LIMIT
    const firstEncoder = useHardware ? await detectVideoEncoder(ffmpegPath) : SOFTWARE_ENCODER
    if (res.writableEnded || req.destroyed) return

    let current: ChildProcess | null = null
    const forget = (child: ChildProcess): void => {
      children.delete(child)
      if (sessionId && sessions.get(sessionId) === child) sessions.delete(sessionId)
    }

    const start = (encoder: VideoEncoder): void => {
      const hardware = encoder.kind !== 'libx264'
      const child = spawn(
        ffmpegPath,
        buildArgs(upstream.href, probe, isVod, startSeconds, { ...options, encoder }),
        { stdio: ['ignore', 'pipe', 'pipe'] }
      )
      current = child
      children.add(child)
      if (sessionId) sessions.set(sessionId, child)

      let started = false
      let finished = false
      const begin = (): void => {
        started = true
        if (hardware) hardwareFailures = 0
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' })
      }

      // A hardware pipeline that dies before its first byte (a driver
      // hiccup, a source the GPU won't take) is retried on libx264, unseen by
      // the renderer — which is why a hardware run's headers wait for its
      // first output: until then the request can still be answered by the
      // retry. Killed children (seek, client gone) carry a signal and don't
      // count as failures.
      const finish = (code: number | null, signal: NodeJS.Signals | null): void => {
        if (finished) return
        finished = true
        forget(child)
        if (current !== child) return
        if (hardware && !started && code !== 0 && signal === null && !res.destroyed) {
          hardwareFailures++
          logError(
            `[media-proxy] ${describeEncoder(encoder)} failed before any output; retrying with libx264`
          )
          start(SOFTWARE_ENCODER)
          return
        }
        if (!res.headersSent) res.writeHead(502)
        if (!res.writableEnded) res.end()
      }

      child.stderr.on('data', (chunk: Buffer) => {
        logError(`[media-proxy] ffmpeg: ${chunk.toString().trim()}`)
      })
      child.on('error', (err) => {
        logError(`[media-proxy] ffmpeg spawn error: ${err.message}`)
        finish(1, null)
      })
      child.on('close', finish)

      if (hardware) {
        child.stdout.once('data', (chunk: Buffer) => {
          child.stdout.pause()
          begin()
          res.write(chunk)
          child.stdout.pipe(res)
        })
      } else {
        begin()
        child.stdout.pipe(res)
      }
    }

    // The response closing (client went away, or the pipe finished) is what
    // ends this child. `res` 'close' is the reliable signal for that; the
    // request's own 'close' has changed meaning across Node versions.
    res.on('close', () => {
      if (!current) return
      forget(current)
      current.kill('SIGKILL')
    })

    start(firstEncoder)
  })

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject)
    server!.listen(0, '127.0.0.1', resolve)
  })
  return (server!.address() as AddressInfo).port
}

export function stopMediaProxy(): void {
  for (const child of children) child.kill('SIGKILL')
  children.clear()
  sessions.clear()
  server?.close()
  server = null
}

import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { randomBytes } from 'crypto'
import { spawn, execFileSync, type ChildProcess } from 'child_process'
import ffmpegStatic from 'ffmpeg-static'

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
 *  - **VOD** (`mode=vod`): Chromium can't demux Matroska at all, and Xtream
 *    libraries are heavily .mkv. Same remux, plus `t` (start offset) and
 *    `session` (supersede the previous child) so the renderer can seek by
 *    restarting the stream at a new offset.
 *
 * Fragmented MP4 has no Content-Length and reports `duration === Infinity`, so
 * the renderer drives a virtual timeline over this — see useVodTimeline.ts.
 */

type MediaProbe = {
  videoCodec: string | null
  audioCodec: string | null
  durationSecs: number | null
}

// Codecs Chromium can decode inside fragmented MP4 — anything else has to be
// re-encoded rather than copied. Deliberately conservative: an *unknown* codec
// (probe failed) is copied, matching the long-standing live behavior, so a
// flaky probe can never silently turn a cheap remux into a full transcode.
const COPYABLE_VIDEO = new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1'])
const COPYABLE_AUDIO = new Set(['aac', 'mp3'])

// ffmpeg with no output exits right after printing stream info to stderr.
async function probeMedia(url: string): Promise<MediaProbe> {
  const cached = probeCache.get(url)
  if (cached) return cached

  const probe = await new Promise<MediaProbe>((resolve) => {
    // Cap ffmpeg's stream analysis (bytes / microseconds) — the defaults can
    // chew through many seconds of a live stream before printing stream info,
    // and this probe gates playback start.
    const child = spawn(
      ffmpegPath,
      ['-hide_banner', '-probesize', '5000000', '-analyzeduration', '5000000', '-i', url],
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

function parseProbe(stderr: string): MediaProbe {
  const duration = stderr.match(/Duration:\s*(\d+):(\d\d):(\d\d)\.(\d+)/)
  return {
    videoCodec: stderr.match(/Video:\s*(\w+)/)?.[1] ?? null,
    audioCodec: stderr.match(/Audio:\s*(\w+)/)?.[1] ?? null,
    durationSecs: duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : null
  }
}

function buildArgs(url: string, probe: MediaProbe, isVod: boolean, startSeconds: number): string[] {
  const transcodeVideo = !!probe.videoCodec && !COPYABLE_VIDEO.has(probe.videoCodec)
  // Live always transcodes audio: the renderer only proxies a live channel
  // when MSE rejected its audio, and that includes ADTS AAC Main (mp4a.40.1),
  // which the probe reports as plain `aac` — copying it would reproduce the
  // exact failure the proxy exists to fix.
  const copyAudio = isVod && !!probe.audioCodec && COPYABLE_AUDIO.has(probe.audioCodec)
  // A copied video stream can only start at the keyframe *before* the seek
  // point, while a transcoded audio stream starts exactly on it. Fragmented
  // MP4 with empty_moov can't carry an edit list, so ffmpeg papers over that
  // gap by stretching the first audio sample's duration — which Chromium
  // ignores, playing the audio early by (seek point − keyframe), and showing
  // pre-roll frames the renderer's seekBase math doesn't account for.
  // -noaccurate_seek starts audio at the keyframe too, and delay_moov lets the
  // muxer write a real edit list that hides both streams' pre-roll, so t=0 of
  // the output is the requested second in picture and sound. Measured in
  // Electron's Chromium; t=0 and live keep the old flags (delay_moov misplaces
  // a source audio track that starts later than its video).
  const seeking = isVod && startSeconds > 0

  return [
    '-hide_banner',
    '-loglevel',
    'error',
    // Resume dropped upstream HTTP connections instead of ending the pipe
    '-reconnect',
    '1',
    // Live streams can't be re-ranged on reconnect; VOD files can, and the
    // flag would force a restart-from-zero rather than a resume.
    ...(isVod ? [] : ['-reconnect_streamed', '1']),
    '-reconnect_delay_max',
    '4',
    // Input seeking (before -i): ffmpeg issues a Range request and starts
    // decoding there, rather than decoding and discarding from zero. Output
    // timestamps rebase to 0, which is what the renderer's seekBase math
    // assumes — don't add -copyts.
    ...(seeking ? ['-noaccurate_seek', '-ss', String(startSeconds)] : []),
    '-i',
    url,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    ...(transcodeVideo
      ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p']
      : [
          '-c:v',
          'copy',
          // HEVC copied into MP4 defaults to the `hev1` sample entry; macOS
          // decodes reliably only with `hvc1`.
          ...(probe.videoCodec === 'hevc' ? ['-tag:v', 'hvc1'] : [])
        ]),
    ...(copyAudio ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-ac', '2', '-b:a', '192k']),
    '-f',
    'mp4',
    '-movflags',
    seeking
      ? 'frag_keyframe+empty_moov+delay_moov+default_base_moof'
      : 'frag_keyframe+empty_moov+default_base_moof',
    'pipe:1'
  ]
}

function parseUpstream(raw: string | null): URL | null {
  let upstream: URL
  try {
    upstream = new URL(raw ?? '')
  } catch {
    return null
  }
  if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') return null
  return upstream
}

export async function startMediaProxy(): Promise<number> {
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
    const hevcHint = reqUrl.searchParams.get('hevc')
    const probe: MediaProbe =
      !isVod && hevcHint !== null
        ? { videoCodec: hevcHint === '1' ? 'hevc' : null, audioCodec: null, durationSecs: null }
        : await probeMedia(upstream.href)
    if (res.writableEnded || req.destroyed) return

    const child = spawn(ffmpegPath, buildArgs(upstream.href, probe, isVod, startSeconds), {
      stdio: ['ignore', 'pipe', 'pipe']
    })
    children.add(child)
    if (sessionId) sessions.set(sessionId, child)

    const forget = (): void => {
      children.delete(child)
      if (sessionId && sessions.get(sessionId) === child) sessions.delete(sessionId)
    }

    child.stderr.on('data', (chunk: Buffer) => {
      console.error(`[media-proxy] ffmpeg: ${chunk.toString().trim()}`)
    })
    child.on('error', (err) => {
      console.error(`[media-proxy] ffmpeg spawn error: ${err.message}`)
      forget()
      if (!res.headersSent) res.writeHead(502)
      if (!res.writableEnded) res.end()
    })

    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' })
    child.stdout.pipe(res)

    req.on('close', () => {
      forget()
      child.kill('SIGKILL')
    })
    child.on('close', () => {
      forget()
      if (!res.writableEnded) res.end()
    })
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

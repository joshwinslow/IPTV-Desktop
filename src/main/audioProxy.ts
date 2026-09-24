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
// Keys are full credentialed stream URLs, so bound the cache rather than let
// it grow for the life of the process (insertion order ≈ oldest first).
const VIDEO_CODEC_CACHE_MAX = 100
const videoCodecCache = new Map<string, string | null>()

// The server binds to 127.0.0.1 only, but that still means any other local
// process (or a web page's <video src>, since cross-origin media GETs aren't
// blocked by CORS) could otherwise hit it and make this app spawn ffmpeg
// against an arbitrary URL. A per-launch random token — known only to this
// app's own renderer via preload's contextBridge — closes that off. Never
// persisted, so it also can't be replayed across relaunches.
const authToken = randomBytes(16).toString('hex')

export function getAudioProxyToken(): string {
  return authToken
}

// A desktop session only ever plays one or two streams at a time; this just
// bounds how many concurrent ffmpeg children an unauthenticated-looking
// flood of requests (or a runaway retry loop) could spawn.
const MAX_CONCURRENT_PROXIES = 6

/**
 * Chromium can't decode Dolby (AC-3/E-AC-3) audio, so silent streams are
 * re-served through ffmpeg: video copied untouched, audio transcoded to
 * stereo AAC, muxed as fragmented MP4 the <video> element can play directly.
 */

// HEVC copied into MP4 defaults to the `hev1` sample entry; macOS decodes
// reliably only with `hvc1`, so we need to know the codec before muxing.
// ffmpeg with no output exits after printing stream info to stderr.
async function probeVideoCodec(url: string): Promise<string | null> {
  if (videoCodecCache.has(url)) return videoCodecCache.get(url) ?? null

  const codec = await new Promise<string | null>((resolve) => {
    // Cap ffmpeg's stream analysis (bytes / microseconds) — the defaults can
    // chew through many seconds of a live stream before printing stream info,
    // and this probe gates playback start.
    const probe = spawn(
      ffmpegPath,
      ['-hide_banner', '-probesize', '5000000', '-analyzeduration', '5000000', '-i', url],
      {
        stdio: ['ignore', 'ignore', 'pipe']
      }
    )
    children.add(probe)

    let stderr = ''
    let settled = false
    const timer = setTimeout(() => probe.kill('SIGKILL'), 20000)
    const finish = (result: string | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }

    probe.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
      // The codec line appears as soon as ffmpeg has identified the streams;
      // no need to wait out the rest of the probe once it's printed.
      const match = stderr.match(/Video: (\w+)/)
      if (match) {
        finish(match[1])
        probe.kill('SIGKILL')
      }
    })
    probe.on('error', () => {
      finish(null)
    })
    probe.on('close', () => {
      children.delete(probe)
      finish(stderr.match(/Video: (\w+)/)?.[1] ?? null)
    })
  })

  videoCodecCache.set(url, codec)
  if (videoCodecCache.size > VIDEO_CODEC_CACHE_MAX) {
    videoCodecCache.delete(videoCodecCache.keys().next().value!)
  }
  return codec
}

export async function startAudioProxy(): Promise<number> {
  server = createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (reqUrl.pathname !== '/stream') {
      res.writeHead(404).end()
      return
    }
    if (reqUrl.searchParams.get('token') !== authToken) {
      res.writeHead(403).end()
      return
    }
    if (children.size >= MAX_CONCURRENT_PROXIES) {
      res.writeHead(503).end()
      return
    }

    let upstream: URL
    try {
      upstream = new URL(reqUrl.searchParams.get('src') ?? '')
    } catch {
      res.writeHead(400).end()
      return
    }
    if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') {
      res.writeHead(400).end()
      return
    }

    // The renderer usually already knows the video codec from hls.js's
    // BUFFER_CODECS (the same event that detected the Dolby audio), so it
    // passes `hevc=1|0` and the probe — an extra upstream connection that
    // gates playback start by a few seconds — is skipped. Probing remains the
    // fallback for when hls.js never reported a video codec.
    const hevcHint = reqUrl.searchParams.get('hevc')
    const isHevc =
      hevcHint !== null ? hevcHint === '1' : (await probeVideoCodec(upstream.href)) === 'hevc'
    if (res.writableEnded || req.destroyed) return

    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      // Resume dropped upstream HTTP connections instead of ending the pipe
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '4',
      '-i',
      upstream.href,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'copy',
      ...(isHevc ? ['-tag:v', 'hvc1'] : []),
      '-c:a',
      'aac',
      '-ac',
      '2',
      '-b:a',
      '192k',
      '-f',
      'mp4',
      '-movflags',
      'frag_keyframe+empty_moov+default_base_moof',
      'pipe:1'
    ]
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    children.add(child)

    child.stderr.on('data', (chunk: Buffer) => {
      console.error(`[audio-proxy] ffmpeg: ${chunk.toString().trim()}`)
    })
    child.on('error', (err) => {
      console.error(`[audio-proxy] ffmpeg spawn error: ${err.message}`)
      children.delete(child)
      if (!res.headersSent) res.writeHead(502)
      if (!res.writableEnded) res.end()
    })

    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' })
    child.stdout.pipe(res)

    const stop = (): void => {
      children.delete(child)
      child.kill('SIGKILL')
    }
    req.on('close', stop)
    child.on('close', () => {
      children.delete(child)
      if (!res.writableEnded) res.end()
    })
  })

  await new Promise<void>((resolve, reject) => {
    server!.once('error', reject)
    server!.listen(0, '127.0.0.1', resolve)
  })
  return (server!.address() as AddressInfo).port
}

export function stopAudioProxy(): void {
  for (const child of children) child.kill('SIGKILL')
  children.clear()
  server?.close()
  server = null
}

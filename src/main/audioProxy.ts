import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { spawn, type ChildProcess } from 'child_process'
import ffmpegStatic from 'ffmpeg-static'

// ffmpeg-static resolves inside app.asar when packaged, but binaries can only
// run from the unpacked copy (see asarUnpack in electron-builder.yml)
const ffmpegPath = (ffmpegStatic as string).replace('app.asar', 'app.asar.unpacked')

let server: Server | null = null
const children = new Set<ChildProcess>()
const videoCodecCache = new Map<string, string | null>()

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
    const probe = spawn(ffmpegPath, ['-hide_banner', '-i', url], {
      stdio: ['ignore', 'ignore', 'pipe']
    })
    children.add(probe)
    let stderr = ''
    probe.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    const timer = setTimeout(() => probe.kill('SIGKILL'), 20000)
    probe.on('error', () => {
      clearTimeout(timer)
      resolve(null)
    })
    probe.on('close', () => {
      clearTimeout(timer)
      children.delete(probe)
      resolve(stderr.match(/Video: (\w+)/)?.[1] ?? null)
    })
  })

  videoCodecCache.set(url, codec)
  return codec
}

export async function startAudioProxy(): Promise<number> {
  server = createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (reqUrl.pathname !== '/stream') {
      res.writeHead(404).end()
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

    const videoCodec = await probeVideoCodec(upstream.href)
    if (res.writableEnded || req.destroyed) return

    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      upstream.href,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-c:v',
      'copy',
      ...(videoCodec === 'hevc' ? ['-tag:v', 'hvc1'] : []),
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

    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' })
    child.stdout.pipe(res)

    const stop = (): void => {
      children.delete(child)
      child.kill('SIGKILL')
    }
    req.on('close', stop)
    child.on('close', () => {
      children.delete(child)
      res.end()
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

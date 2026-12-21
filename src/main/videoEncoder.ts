import { execFile } from 'child_process'
import { readdirSync } from 'fs'
import { encoderTestArgs, SOFTWARE_ENCODER, type VideoEncoder } from './ffmpegArgs'
import { logInfo } from './logger'

// Picks the H.264 encoder for VOD transcodes once per launch. Linux only:
// that's where every HEVC title is re-encoded (Chromium has no HEVC decoder
// there), while macOS and Windows decode HEVC natively and only transcode
// rare legacy codecs — and the hardware recipes are only verified on Linux.
//
// Order: NVENC, then VA-API on each render node, then libx264. NVENC first
// because a discrete card's encoder is the fastest (4K60 at 2.2x real time
// vs an iGPU's 0.65x) and also the only one with GPU HDR tone mapping here.
// Detection runs each candidate's real filter chain on one generated second
// of video — a listed encoder can still fail to open (no driver, NVIDIA's
// render node under VA-API), and only a run proves it.

const TEST_TIMEOUT_MS = 15000

function run(ffmpegPath: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(
      ffmpegPath,
      args,
      { timeout: TEST_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => resolve({ ok: !err, out: stdout + stderr })
    )
  })
}

function renderNodes(): string[] {
  try {
    return readdirSync('/dev/dri')
      .filter((name) => name.startsWith('renderD'))
      .sort()
      .map((name) => `/dev/dri/${name}`)
  } catch {
    return []
  }
}

async function detect(ffmpegPath: string): Promise<VideoEncoder> {
  if (process.platform !== 'linux') return SOFTWARE_ENCODER

  const [encoders, filters] = await Promise.all([
    run(ffmpegPath, ['-hide_banner', '-encoders']),
    run(ffmpegPath, ['-hide_banner', '-filters'])
  ])

  if (/\bh264_nvenc\b/.test(encoders.out)) {
    const nvenc = { kind: 'nvenc', libplacebo: false } as const
    if ((await run(ffmpegPath, encoderTestArgs(nvenc, false))).ok) {
      const withPlacebo = { kind: 'nvenc', libplacebo: true } as const
      const libplacebo =
        /\blibplacebo\b/.test(filters.out) &&
        (await run(ffmpegPath, encoderTestArgs(withPlacebo, true))).ok
      return { kind: 'nvenc', libplacebo }
    }
  }

  if (/\bh264_vaapi\b/.test(encoders.out)) {
    for (const device of renderNodes()) {
      const vaapi = { kind: 'vaapi', device } as const
      if ((await run(ffmpegPath, encoderTestArgs(vaapi, false))).ok) return vaapi
    }
  }

  return SOFTWARE_ENCODER
}

let detected: Promise<VideoEncoder> | null = null

/** Starts detection (once) and resolves to the encoder VOD transcodes use. */
export function detectVideoEncoder(ffmpegPath: string): Promise<VideoEncoder> {
  if (!detected) {
    detected = detect(ffmpegPath)
      .catch(() => SOFTWARE_ENCODER)
      .then((encoder) => {
        logInfo(`[media-proxy] VOD video encoder: ${describeEncoder(encoder)}`)
        return encoder
      })
  }
  return detected
}

export function describeEncoder(encoder: VideoEncoder): string {
  switch (encoder.kind) {
    case 'nvenc':
      return `h264_nvenc${encoder.libplacebo ? ' (libplacebo HDR tone mapping)' : ''}`
    case 'vaapi':
      return `h264_vaapi on ${encoder.device}`
    default:
      return 'libx264'
  }
}

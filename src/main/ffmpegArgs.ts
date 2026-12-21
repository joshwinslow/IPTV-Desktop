// Pure ffmpeg argument/probe logic for mediaProxy.ts, kept free of Electron
// and child_process so it can be unit tested.

export type MediaProbe = {
  videoCodec: string | null
  audioCodec: string | null
  durationSecs: number | null
  // PQ or HLG transfer on the video stream. Only consulted when HEVC is being
  // re-encoded, to decide on tone mapping; absent means "not known to be HDR".
  hdr?: boolean
}

// Options the probe can't tell us: what the *client* can decode, and what
// this ffmpeg build supports.
export type BuildOptions = {
  // Chromium plays HEVC only through an OS decoder (VideoToolbox on macOS,
  // Media Foundation on Windows) and ships no software fallback, so on Linux
  // a copied HEVC track buffers as audio over a black frame. `false` makes
  // HEVC take the re-encode path; omitted keeps the copy.
  clientPlaysHevc?: boolean
  // Whether ffmpeg has zscale + tonemap (zscale needs libzimg, which not
  // every build carries — a missing filter would fail the whole transcode).
  tonemap?: boolean
  // Whether ffmpeg has -readrate_catchup (FFmpeg 8.0+; the bundled
  // ffmpeg-static 7.0 doesn't, and an unknown option fails the spawn).
  readrateCatchup?: boolean
  // Thread cap for a VOD video transcode (decoder, filters and x264 each).
  // Omitted leaves ffmpeg's default of roughly one thread per core.
  threads?: number
  // Which H.264 encoder a VOD video transcode uses (see videoEncoder.ts for
  // detection). Omitted means libx264. Live always uses libx264.
  encoder?: VideoEncoder
  // Sent as -user_agent. Pass the app's own (Chromium) user agent: a panel
  // CDN answered ffmpeg's default `Lavf/…` with 403 on live playlist reloads,
  // ending the stream ~12s in, while the same requests from hls.js succeed.
  userAgent?: string
}

// A hardware encoder drops a VOD transcode from ~1.5-13 CPU cores to a few
// percent of one (measured on a 1080p HEVC source: libx264 35 CPU-seconds
// per 20s of video, NVENC 0.6, VAAPI 0.5). Frames are decoded on the GPU
// where it can (`-hwaccel` without -hwaccel_output_format: an unsupported
// codec falls back to software decoding instead of failing), downloaded,
// and uploaded to the encoder — a few percent dearer than keeping frames on
// the GPU, but the same filter chain then works whichever decoder ran.
export type VideoEncoder =
  | { kind: 'libx264' }
  // `libplacebo`: HDR tone mapping on the GPU through Vulkan works with
  // this ffmpeg (58 CPU-seconds per 20s of HDR10 on the CPU path, 1.5 here).
  | { kind: 'nvenc'; libplacebo: boolean }
  // `device`: the DRI render node whose VA-API driver can encode H.264.
  | { kind: 'vaapi'; device: string }

export const SOFTWARE_ENCODER: VideoEncoder = { kind: 'libx264' }

const PLACEBO_HDR_TO_SDR =
  'libplacebo=tonemapping=auto:colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv:format=yuv420p'

// An integrated GPU's encoder can't keep up with 4K: the Ryzen 9800X3D's
// iGPU managed 0.65x real time on 4K60, 1.45x once scaled to 1080p first.
const VAAPI_MAX_WIDTH = 'min(iw\\,1920)'

/**
 * Input options (before -i) and video-stream options for a VOD transcode on
 * a hardware encoder. `hdr` is the probe's verdict; `cpuTonemap` whether the
 * zscale chain is available for encoders without a GPU tone mapper.
 */
export function hardwareVideoArgs(
  encoder: Exclude<VideoEncoder, { kind: 'libx264' }>,
  hdr: boolean,
  cpuTonemap: boolean
): { input: string[]; video: string[] } {
  if (encoder.kind === 'nvenc') {
    const gpuTonemap = hdr && encoder.libplacebo
    const filter = gpuTonemap
      ? `hwupload,${PLACEBO_HDR_TO_SDR},hwdownload,format=yuv420p`
      : hdr && cpuTonemap
        ? HDR_TO_SDR_FILTER
        : // 10-bit sources decode to p010, which h264_nvenc rejects
          'format=nv12|yuv420p'
    return {
      input: [
        '-hwaccel',
        'cuda',
        ...(gpuTonemap ? ['-init_hw_device', 'vulkan=vk', '-filter_hw_device', 'vk'] : [])
      ],
      video: [
        '-vf',
        filter,
        '-c:v',
        'h264_nvenc',
        '-preset',
        'p4',
        // Constant quality, the NVENC equivalent of x264's -crf
        '-rc',
        'vbr',
        '-cq',
        '23',
        '-b:v',
        '0'
      ]
    }
  }
  const filter =
    hdr && cpuTonemap
      ? `scale=w=${VAAPI_MAX_WIDTH}:h=-2,${HDR_TO_SDR_FILTER},format=nv12,hwupload`
      : `format=nv12,hwupload,scale_vaapi=w=${VAAPI_MAX_WIDTH}:h=-2`
  return {
    input: [
      // One named device for decode, upload and encode; separate
      // -hwaccel_device / -vaapi_device flags would open two
      '-init_hw_device',
      `vaapi=va:${encoder.device}`,
      '-hwaccel',
      'vaapi',
      '-hwaccel_device',
      'va',
      '-filter_hw_device',
      'va'
    ],
    video: ['-vf', filter, '-c:v', 'h264_vaapi', '-qp', '23']
  }
}

/**
 * Runs an encoder's real filter chain over one second of generated video, for
 * startup detection: an encoder listed by `-encoders` can still fail to open
 * (no driver, wrong GPU, NVIDIA's VA-API node), and only a run proves it.
 */
export function encoderTestArgs(
  encoder: Exclude<VideoEncoder, { kind: 'libx264' }>,
  hdr: boolean
): string[] {
  const { input, video } = hardwareVideoArgs(encoder, hdr, false)
  const source = hdr
    ? 'testsrc2=size=1280x720:rate=30:duration=1,format=yuv420p10le,' +
      'setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc'
    : 'testsrc2=size=1280x720:rate=30:duration=1'
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    ...input,
    '-f',
    'lavfi',
    '-i',
    source,
    ...video,
    '-f',
    'null',
    '-'
  ]
}

/** Whether buildArgs will re-encode this video stream rather than copy it. */
export function transcodesVideo(probe: MediaProbe, clientPlaysHevc?: boolean): boolean {
  return (
    (!!probe.videoCodec && !COPYABLE_VIDEO.has(probe.videoCodec)) ||
    (probe.videoCodec === 'hevc' && clientPlaysHevc === false)
  )
}

// A VOD file has no natural pace: an unthrottled transcode runs every core
// flat out until Chromium's buffer fills, idles, then does it again — measured
// at ~13 of 16 cores and a 30°C CPU temperature jump in 6 seconds on a 1080p
// HEVC title. Reading the input at playback speed spreads the same work into
// a steady load. The initial burst is read unthrottled so playback (and every
// seek, which respawns ffmpeg) starts as fast as before; catch-up bounds the
// speed after the reader stalls (paused video, full buffer, a slow panel).
// FFmpeg 8's own default is 1.05x, which takes ~100s to rebuild 5s of buffer
// lost to a network hiccup; 1.5x recovers in 10s at a bounded cost.
// Measured on the bundled 7.0 (no catch-up option) the post-stall read is
// faster but still not a full-speed burst.
export const VOD_PACING_BURST_SECS = 10
export const VOD_PACING_CATCHUP = 1.5

// HEVC IPTV channels are usually Main 10 HDR (BT.2020 + PQ). Squeezing that
// into 8-bit H.264 without a transfer conversion washes the picture out to
// flat grey, so HDR sources get tone-mapped on the way through.
export const HDR_TO_SDR_FILTER =
  'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,' +
  'tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p'

// Codecs Chromium can decode inside fragmented MP4 — anything else has to be
// re-encoded rather than copied. Deliberately conservative: an *unknown* codec
// (probe failed) is copied, matching the long-standing live behavior, so a
// flaky probe can never silently turn a cheap remux into a full transcode.
export const COPYABLE_VIDEO = new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1'])
export const COPYABLE_AUDIO = new Set(['aac', 'mp3'])

// The input URL comes from the panel (and an HLS playlist it serves can
// point anywhere), so restrict what ffmpeg may open to network fetches —
// never file:, concat:, subfile: and friends. `crypto` covers AES-128 HLS
// segments. Goes immediately before `-i` in every spawn.
export const PROTOCOL_WHITELIST = ['-protocol_whitelist', 'http,https,tcp,tls,crypto']

/** `-user_agent` for an input (see BuildOptions.userAgent); nothing if unknown. */
export function userAgentArgs(userAgent?: string): string[] {
  return userAgent ? ['-user_agent', userAgent] : []
}

export function parseProbe(stderr: string): MediaProbe {
  const duration = stderr.match(/Duration:\s*(\d+):(\d\d):(\d\d)\.(\d+)/)
  // The whole video stream line, e.g.
  //   Stream #0:0: Video: hevc (Main 10), yuv420p10le(tv, bt2020nc/bt2020/smpte2084), …
  // The codec comes first but the colour transfer trails it.
  const videoLine = stderr.match(/Video:\s*(\w+)[^\n]*/)
  return {
    videoCodec: videoLine?.[1] ?? null,
    audioCodec: stderr.match(/Audio:\s*(\w+)/)?.[1] ?? null,
    durationSecs: duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : null,
    // smpte2084 = PQ, arib-std-b67 = HLG; either means HDR.
    hdr: !!videoLine && /smpte2084|arib-std-b67/.test(videoLine[0])
  }
}

export function buildArgs(
  url: string,
  probe: MediaProbe,
  isVod: boolean,
  startSeconds: number,
  options: BuildOptions = {}
): string[] {
  const transcodeVideo = transcodesVideo(probe, options.clientPlaysHevc)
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
  // Live arrives at playback speed already, and a remux (copy) is cheap
  // enough that throttling it would only slow seeks down — so pacing and the
  // thread cap apply to VOD video transcodes alone.
  const paceVod = isVod && transcodeVideo
  const threads = paceVod && options.threads ? String(options.threads) : null
  const encoder = options.encoder ?? SOFTWARE_ENCODER
  const hardware =
    paceVod && encoder.kind !== 'libx264'
      ? hardwareVideoArgs(encoder, !!probe.hdr, !!options.tonemap)
      : null

  return [
    '-hide_banner',
    '-loglevel',
    'error',
    // Resume dropped upstream HTTP connections instead of ending the pipe.
    // No -reconnect_streamed: live inputs are always HLS playlists, and with
    // FFmpeg 9.1 it makes the HLS demuxer retry segment connections the CDN
    // has closed ("Error reading HTTP response… Will reconnect") until the
    // first segment fails — live hung on "Converting…" forever (Dec 2026).
    '-reconnect',
    '1',
    '-reconnect_delay_max',
    '4',
    // Input seeking (before -i): ffmpeg issues a Range request and starts
    // decoding there, rather than decoding and discarding from zero. Output
    // timestamps rebase to 0, which is what the renderer's seekBase math
    // assumes — don't add -copyts.
    ...(seeking ? ['-noaccurate_seek', '-ss', String(startSeconds)] : []),
    ...(paceVod
      ? [
          '-readrate',
          '1',
          '-readrate_initial_burst',
          String(VOD_PACING_BURST_SECS),
          ...(options.readrateCatchup ? ['-readrate_catchup', String(VOD_PACING_CATCHUP)] : [])
        ]
      : []),
    // Before -i: the input's decoder threads. Repeated after -c:v for x264.
    ...(threads ? ['-threads', threads, '-filter_threads', threads] : []),
    ...(hardware ? hardware.input : []),
    ...userAgentArgs(options.userAgent),
    ...PROTOCOL_WHITELIST,
    '-i',
    url,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    ...(hardware
      ? hardware.video
      : transcodeVideo
        ? [
            ...(probe.hdr && options.tonemap ? ['-vf', HDR_TO_SDR_FILTER] : []),
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '23',
            '-pix_fmt',
            'yuv420p',
            ...(threads ? ['-threads', threads] : []),
            // Live fragments are cut at keyframes, so x264's 250-frame GOP
            // would hold seconds of video back before the first one flushes;
            // zerolatency drops the lookahead that adds the same kind of delay.
            ...(isVod
              ? []
              : ['-tune', 'zerolatency', '-force_key_frames', 'expr:gte(t,n_forced*2)'])
          ]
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

export function parseUpstream(raw: string | null): URL | null {
  let upstream: URL
  try {
    upstream = new URL(raw ?? '')
  } catch {
    return null
  }
  if (upstream.protocol !== 'http:' && upstream.protocol !== 'https:') return null
  return upstream
}

// Pure ffmpeg argument/probe logic for mediaProxy.ts, kept free of Electron
// and child_process so it can be unit tested.

export type MediaProbe = {
  videoCodec: string | null
  audioCodec: string | null
  durationSecs: number | null
}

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

export function parseProbe(stderr: string): MediaProbe {
  const duration = stderr.match(/Duration:\s*(\d+):(\d\d):(\d\d)\.(\d+)/)
  return {
    videoCodec: stderr.match(/Video:\s*(\w+)/)?.[1] ?? null,
    audioCodec: stderr.match(/Audio:\s*(\w+)/)?.[1] ?? null,
    durationSecs: duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : null
  }
}

export function buildArgs(
  url: string,
  probe: MediaProbe,
  isVod: boolean,
  startSeconds: number
): string[] {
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
    ...PROTOCOL_WHITELIST,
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

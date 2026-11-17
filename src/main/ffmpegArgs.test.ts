import { describe, expect, it } from 'vitest'
import { buildArgs, parseProbe, parseUpstream, type MediaProbe } from './ffmpegArgs'

const URL_IN = 'http://panel.example/live/u/p/1.ts'
const unknown: MediaProbe = { videoCodec: null, audioCodec: null, durationSecs: null }

describe('buildArgs', () => {
  it('live with an hevc hint: copies video with hvc1 tag, always transcodes audio', () => {
    expect(
      buildArgs(URL_IN, { videoCodec: 'hevc', audioCodec: null, durationSecs: null }, false, 0)
    ).toMatchSnapshot()
  })

  it('live with an unknown probe copies video and transcodes audio', () => {
    const args = buildArgs(URL_IN, unknown, false, 0)
    expect(args).toMatchSnapshot()
    expect(args).toContain('-reconnect_streamed')
    expect(args.join(' ')).toContain('-c:v copy')
    expect(args.join(' ')).toContain('-c:a aac -ac 2')
  })

  it('live never copies audio even when the probe says aac', () => {
    const args = buildArgs(
      URL_IN,
      { videoCodec: 'h264', audioCodec: 'aac', durationSecs: null },
      false,
      0
    )
    expect(args.join(' ')).toContain('-c:a aac -ac 2')
    expect(args.join(' ')).not.toContain('-c:a copy')
  })

  it('VOD at t=0 copies aac audio, no seek flags, no delay_moov', () => {
    const args = buildArgs(
      URL_IN,
      { videoCodec: 'h264', audioCodec: 'aac', durationSecs: 100 },
      true,
      0
    )
    expect(args).toMatchSnapshot()
    expect(args).not.toContain('-ss')
    expect(args).not.toContain('-reconnect_streamed')
    expect(args.join(' ')).toContain('-c:a copy')
    expect(args.join(' ')).not.toContain('delay_moov')
  })

  it('VOD seeking puts -noaccurate_seek -ss before -i and adds delay_moov', () => {
    const args = buildArgs(
      URL_IN,
      { videoCodec: 'h264', audioCodec: 'ac3', durationSecs: 100 },
      true,
      42
    )
    expect(args).toMatchSnapshot()
    const ss = args.indexOf('-ss')
    expect(args[ss - 1]).toBe('-noaccurate_seek')
    expect(args[ss + 1]).toBe('42')
    expect(ss).toBeLessThan(args.indexOf('-i'))
    expect(args.join(' ')).toContain('delay_moov')
    expect(args.join(' ')).toContain('-c:a aac')
  })

  it('transcodes an uncopyable video codec', () => {
    const args = buildArgs(
      URL_IN,
      { videoCodec: 'mpeg2video', audioCodec: null, durationSecs: null },
      true,
      0
    )
    expect(args.join(' ')).toContain('-c:v libx264')
  })
})

describe('protocol whitelist', () => {
  it('sits immediately before -i for live and VOD', () => {
    for (const args of [
      buildArgs(URL_IN, unknown, false, 0),
      buildArgs(URL_IN, unknown, true, 30)
    ]) {
      const i = args.indexOf('-i')
      expect(args.slice(i - 2, i)).toEqual(['-protocol_whitelist', 'http,https,tcp,tls,crypto'])
    }
  })
})

describe('parseProbe', () => {
  it('reads codecs and duration from ffmpeg stderr', () => {
    const stderr = [
      "Input #0, matroska,webm, from 'http://x/y.mkv':",
      '  Duration: 01:47:12.34, start: 0.000000, bitrate: 5000 kb/s',
      '  Stream #0:0: Video: hevc (Main 10), yuv420p10le, 1920x1080',
      '  Stream #0:1(eng): Audio: eac3, 48000 Hz, 5.1(side), fltp, 640 kb/s',
      'At least one output file must be specified'
    ].join('\n')
    expect(parseProbe(stderr)).toEqual({
      videoCodec: 'hevc',
      audioCodec: 'eac3',
      durationSecs: 3600 + 47 * 60 + 12
    })
  })

  it('returns nulls for unparseable output', () => {
    expect(parseProbe('Connection refused')).toEqual(unknown)
  })
})

describe('parseUpstream', () => {
  it('accepts http and https', () => {
    expect(parseUpstream('http://a/b')?.href).toBe('http://a/b')
    expect(parseUpstream('https://a/b')?.href).toBe('https://a/b')
  })

  it('rejects other schemes, garbage and null', () => {
    expect(parseUpstream('file:///etc/passwd')).toBeNull()
    expect(parseUpstream('rtmp://a/b')).toBeNull()
    expect(parseUpstream('not a url')).toBeNull()
    expect(parseUpstream(null)).toBeNull()
  })
})

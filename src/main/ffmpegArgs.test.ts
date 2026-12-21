import { describe, expect, it } from 'vitest'
import {
  buildArgs,
  HDR_TO_SDR_FILTER,
  parseProbe,
  parseUpstream,
  VOD_PACING_BURST_SECS,
  VOD_PACING_CATCHUP,
  type MediaProbe
} from './ffmpegArgs'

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

describe('HEVC the client cannot decode', () => {
  const hevc: MediaProbe = { videoCodec: 'hevc', audioCodec: null, durationSecs: null }

  it('copies HEVC when the client can decode it (or does not say)', () => {
    for (const options of [{}, { clientPlaysHevc: true }]) {
      const args = buildArgs(URL_IN, hevc, false, 0, options).join(' ')
      expect(args).toContain('-c:v copy -tag:v hvc1')
    }
  })

  it('re-encodes live HEVC to H.264 with short GOPs and no tone mapping for SDR', () => {
    const args = buildArgs(URL_IN, hevc, false, 0, { clientPlaysHevc: false, tonemap: true })
    expect(args).toMatchSnapshot()
    expect(args).not.toContain('-vf')
    expect(args).not.toContain('hvc1')
    expect(args.join(' ')).toContain('-tune zerolatency')
  })

  it('tone-maps HDR only when the filters are available', () => {
    const hdr = { ...hevc, hdr: true }
    const withFilters = buildArgs(URL_IN, hdr, false, 0, { clientPlaysHevc: false, tonemap: true })
    expect(withFilters[withFilters.indexOf('-vf') + 1]).toBe(HDR_TO_SDR_FILTER)
    expect(withFilters.indexOf('-vf')).toBeLessThan(withFilters.indexOf('-c:v'))
    expect(buildArgs(URL_IN, hdr, false, 0, { clientPlaysHevc: false })).not.toContain('-vf')
  })

  it('leaves non-HEVC video alone', () => {
    const args = buildArgs(
      URL_IN,
      { videoCodec: 'h264', audioCodec: null, durationSecs: null },
      false,
      0,
      { clientPlaysHevc: false }
    )
    expect(args.join(' ')).toContain('-c:v copy')
  })
})

describe('VOD transcode pacing', () => {
  const hevc: MediaProbe = { videoCodec: 'hevc', audioCodec: 'aac', durationSecs: 100 }
  const transcode = { clientPlaysHevc: false, readrateCatchup: true, threads: 8 }

  it('paces a VOD video transcode at playback speed and caps threads', () => {
    const args = buildArgs(URL_IN, hevc, true, 42, transcode)
    expect(args).toMatchSnapshot()
    const i = args.indexOf('-i')
    // Input options: must come before -i to apply to the input
    expect(args.indexOf('-readrate')).toBeLessThan(i)
    expect(args.join(' ')).toContain(
      `-readrate 1 -readrate_initial_burst ${VOD_PACING_BURST_SECS} -readrate_catchup ${VOD_PACING_CATCHUP}`
    )
    expect(args.join(' ')).toContain('-threads 8 -filter_threads 8')
    // Decoder threads before -i, encoder threads after -c:v
    expect(args.indexOf('-threads')).toBeLessThan(i)
    expect(args.lastIndexOf('-threads')).toBeGreaterThan(args.indexOf('libx264'))
  })

  it('omits -readrate_catchup when this ffmpeg lacks it', () => {
    const args = buildArgs(URL_IN, hevc, true, 0, { ...transcode, readrateCatchup: false })
    expect(args).toContain('-readrate')
    expect(args).not.toContain('-readrate_catchup')
  })

  it('leaves VOD remuxes and live transcodes unpaced and uncapped', () => {
    for (const args of [
      buildArgs(URL_IN, hevc, true, 0, { ...transcode, clientPlaysHevc: true }),
      buildArgs(URL_IN, hevc, false, 0, transcode)
    ]) {
      expect(args).not.toContain('-readrate')
      expect(args).not.toContain('-threads')
      expect(args).not.toContain('-filter_threads')
    }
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
      durationSecs: 3600 + 47 * 60 + 12,
      hdr: false
    })
  })

  it('returns nulls for unparseable output', () => {
    expect(parseProbe('Connection refused')).toEqual({ ...unknown, hdr: false })
  })

  it('flags PQ and HLG video as HDR', () => {
    const line = (color: string): string =>
      `  Stream #0:0[0x100]: Video: hevc (Main 10) ([36][0][0][0] / 0x0024), yuv420p10le(tv, ${color}), 3840x2160, 59.94 fps\n`
    expect(parseProbe(line('bt2020nc/bt2020/smpte2084')).hdr).toBe(true)
    expect(parseProbe(line('bt2020nc/bt2020/arib-std-b67')).hdr).toBe(true)
    expect(parseProbe(line('bt709')).hdr).toBe(false)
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

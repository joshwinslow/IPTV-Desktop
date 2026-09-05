import { useCallback, useEffect, useState } from 'react'

/**
 * One timeline interface over VOD's two very different transports, so the
 * control bar never branches on how a title happens to be playing.
 *
 *  - **native** — a direct progressive MP4. The panel serves byte ranges, so
 *    `video.currentTime` seeks for real and `video.duration` is trustworthy.
 *  - **offset** — the ffmpeg proxy. Fragmented MP4 over a pipe has no
 *    Content-Length and reports `duration === Infinity`, and there is no
 *    byte↔time map to range-request against. Seeking therefore means
 *    *restarting* ffmpeg at a new `-ss` offset: the element's own currentTime
 *    returns to 0 and the real position is `seekBase + currentTime`. Duration
 *    has to come from outside (the panel's `duration_secs`, else the proxy's
 *    ffprobe).
 */
export type TimelineMode = 'native' | 'offset'

type Params = {
  video: HTMLVideoElement | null
  mode: TimelineMode
  /** Seconds the current ffmpeg child was started at. Always 0 in native mode. */
  seekBase: number
  /** Offset mode only: requests a restart at `t`. */
  onSeekBaseChange: (t: number) => void
  /** Total runtime when known from metadata. Required for offset mode. */
  knownDurationSecs?: number
}

export type Timeline = {
  /** 0 when unknown — callers must treat that as "no seek bar yet". */
  duration: number
  position: number
  bufferedEnd: number
  canSeek: boolean
  seek: (seconds: number) => void
}

export function useVodTimeline({
  video,
  mode,
  seekBase,
  onSeekBaseChange,
  knownDurationSecs
}: Params): Timeline {
  // One state object rather than three: every sample writes all of them
  // together, and a single setState keeps the rAF loop to one render a frame.
  const [sampled, setSampled] = useState({ position: 0, duration: 0, bufferedEnd: 0 })

  useEffect(() => {
    if (!video) return undefined

    const sample = (): void => {
      setSampled({
        position: video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        bufferedEnd: video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0
      })
    }

    sample()

    // Driven by `timeupdate` (~4 Hz), deliberately not requestAnimationFrame.
    // Every sample re-renders the whole control bar, and rAF would do that 60
    // times a second to move a progress bar by a fraction of a pixel — on a
    // two-hour title, one second of playback is about 0.1px of an 800px track.
    // 4 Hz is already finer than the clock readout's own resolution.
    video.addEventListener('timeupdate', sample)
    video.addEventListener('playing', sample)
    video.addEventListener('pause', sample)
    video.addEventListener('ended', sample)
    video.addEventListener('seeked', sample)
    video.addEventListener('progress', sample)
    video.addEventListener('durationchange', sample)
    video.addEventListener('loadedmetadata', sample)

    return () => {
      video.removeEventListener('timeupdate', sample)
      video.removeEventListener('playing', sample)
      video.removeEventListener('pause', sample)
      video.removeEventListener('ended', sample)
      video.removeEventListener('seeked', sample)
      video.removeEventListener('progress', sample)
      video.removeEventListener('durationchange', sample)
      video.removeEventListener('loadedmetadata', sample)
    }
  }, [video])

  // With no element attached the last sample is stale by definition — read as
  // zeros rather than resetting state from an effect.
  const {
    position: rawPosition,
    duration: rawDuration,
    bufferedEnd: rawBufferedEnd
  } = video ? sampled : { position: 0, duration: 0, bufferedEnd: 0 }

  const offset = mode === 'offset' ? seekBase : 0
  // A proxied pipe's own duration is meaningless, so metadata wins there. In
  // native mode the element is authoritative and metadata is only the fallback
  // for the window before loadedmetadata fires.
  const duration =
    mode === 'offset' ? (knownDurationSecs ?? 0) : rawDuration || (knownDurationSecs ?? 0)

  const position = offset + rawPosition
  const bufferedEnd = offset + rawBufferedEnd

  const seek = useCallback(
    (seconds: number) => {
      const target = Math.max(0, duration > 0 ? Math.min(seconds, duration - 1) : seconds)
      if (mode === 'native') {
        // Imperative DOM API: seeks the media element itself, not a
        // React-managed value.
        // eslint-disable-next-line react-hooks/immutability
        if (video) video.currentTime = target
        return
      }
      // Offset mode: the caller reassigns video.src with the new `t`, which
      // restarts ffmpeg. Zero the sample immediately so the bar lands on the
      // target instead of snapping back to the old position for the second or
      // two the respawn takes.
      setSampled({ position: 0, duration: 0, bufferedEnd: 0 })
      onSeekBaseChange(target)
    },
    [duration, mode, onSeekBaseChange, video]
  )

  return {
    duration,
    position: duration > 0 ? Math.min(position, duration) : position,
    bufferedEnd,
    canSeek: duration > 0,
    seek
  }
}

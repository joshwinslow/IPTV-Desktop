// Duration formatting for VOD: runtimes on detail pages, clock readouts on the
// seek bar. Live TV has neither (no duration, no scrubbing), which is why this
// doesn't live alongside dateUtil.ts's EPG time formatters.

/** Human runtime for metadata rows: "1h 47m", "38m". */
export function formatRuntime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  const totalMinutes = Math.round(seconds / 60)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

/**
 * Clock readout for the seek bar: "4:07", "1:04:07". Hours appear only when
 * the *total* runs past an hour, so a player's elapsed and remaining readouts
 * keep the same width as each other rather than one jumping a digit group
 * mid-playback.
 */
export function formatClock(seconds: number, totalSeconds = seconds): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const secs = safe % 60

  const showHours = Number.isFinite(totalSeconds) && totalSeconds >= 3600
  const pad = (n: number): string => String(n).padStart(2, '0')

  return showHours ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`
}

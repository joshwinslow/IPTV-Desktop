// Session cache of the live-buffer preference, seeded from the persisted
// settings at preload time (same pattern as the volume in StreamPlayer).
// The settings page writes through it so the next stream open picks the new
// value up without an IPC round trip; persistence is debounced because the
// slider fires on every step while dragging.

const MIN_LIVE_BUFFER_SECONDS = 5
const MAX_LIVE_BUFFER_SECONDS = 60

let liveBufferSeconds = Math.min(
  MAX_LIVE_BUFFER_SECONDS,
  Math.max(MIN_LIVE_BUFFER_SECONDS, window.api.initialSettings.liveBufferSeconds)
)
let persistTimer: ReturnType<typeof setTimeout> | null = null

export function getLiveBufferSeconds(): number {
  return liveBufferSeconds
}

export function setLiveBufferSeconds(seconds: number): void {
  liveBufferSeconds = Math.min(MAX_LIVE_BUFFER_SECONDS, Math.max(MIN_LIVE_BUFFER_SECONDS, seconds))
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    window.api.updateSettings({ liveBufferSeconds })
  }, 300)
}

// Session cache of player preferences, seeded from the persisted settings at
// preload time. Module-level (not React state) because StreamPlayer remounts
// on every channel switch, which would otherwise reset these back to their
// defaults each time. Writers debounce-persist through updateSettings so a
// dragged slider doesn't spam IPC.

const MIN_LIVE_BUFFER_SECONDS = 5
const MAX_LIVE_BUFFER_SECONDS = 60

let liveBufferSeconds = Math.min(
  MAX_LIVE_BUFFER_SECONDS,
  Math.max(MIN_LIVE_BUFFER_SECONDS, window.api.initialSettings.liveBufferSeconds)
)
let bufferPersistTimer: ReturnType<typeof setTimeout> | null = null

export function getLiveBufferSeconds(): number {
  return liveBufferSeconds
}

export function setLiveBufferSeconds(seconds: number): void {
  liveBufferSeconds = Math.min(MAX_LIVE_BUFFER_SECONDS, Math.max(MIN_LIVE_BUFFER_SECONDS, seconds))
  if (bufferPersistTimer) clearTimeout(bufferPersistTimer)
  bufferPersistTimer = setTimeout(() => {
    window.api.updateSettings({ liveBufferSeconds })
  }, 300)
}

// Pulled out of StreamPlayer so PlayerControls can read/write it too — the
// table view's persistent bar lets the user adjust volume with nothing
// selected (Apple Music-style), which has no <video> element to carry the
// value. Importing StreamPlayer directly from PlayerControls would cycle,
// since StreamPlayer also renders PlayerControls internally for grid view.
let sessionVolume = window.api.initialSettings.volume
let volumePersistTimer: ReturnType<typeof setTimeout> | null = null

export function getSessionVolume(): number {
  return sessionVolume
}

export function setSessionVolume(volume: number): void {
  sessionVolume = volume
  if (volumePersistTimer) clearTimeout(volumePersistTimer)
  volumePersistTimer = setTimeout(() => {
    window.api.updateSettings({ volume })
  }, 300)
}

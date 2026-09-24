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

// Session volume: StreamPlayer applies it to each new <video> and writes it
// back on 'volumechange'; PlayerControls reads it to seed its slider before
// the element attaches. Lives here rather than in StreamPlayer so
// PlayerControls can import it without a StreamPlayer ↔ PlayerControls cycle.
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

// Types that cross the main ↔ preload ↔ renderer boundary. Defined once here
// so an IPC payload can't drift between the process that sends it and the one
// that receives it. Type-only: every importer uses `import type`, so nothing
// from this file is ever bundled.

export type XtreamSource = {
  id: string
  // Optional common name the user gives the source, shown throughout the app
  // instead of the raw URL. Empty string when unset - display code should
  // fall back to the hostname.
  name: string
  baseUrl: string
  username: string
  password: string
}

export type AppSettings = {
  // 'system' follows the OS appearance (via nativeTheme.themeSource)
  theme: 'light' | 'dark' | 'system'
  volume: number
  windowWidth: number
  windowHeight: number
  // How many seconds behind the live edge hls.js positions playback — the
  // stream's cushion against panel hiccups. User-tunable in Settings.
  liveBufferSeconds: number
}

export type EpgProgram = {
  start_timestamp: number
  stop_timestamp: number
  title: string
  description: string
}

export type EpgRequest = {
  baseUrl: string
  username: string
  password: string
  channelIds: string[]
  // Display window (unix seconds). The cached index holds several days of
  // guide per channel; only programmes overlapping this window are worth
  // structured-cloning across IPC.
  windowStart?: number
  windowEnd?: number
}

// Auto-update state, pushed from main to the renderer. 'unsupported' covers
// builds that can't self-update (dev, unsigned macOS, the .deb) - the UI
// points those users at the GitHub release page instead.
export type UpdateState =
  | { status: 'unsupported' }
  | { status: 'idle'; checkedAt?: number }
  | { status: 'checking' }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready'; version: string }
  | { status: 'error'; message: string }

// TMDB key state for the Settings card. The key itself never leaves main.
export type TmdbKeyStatus =
  | { hasKey: false }
  | {
      hasKey: true
      /** TMDB accepted the key at the last check that reached it. */
      valid: boolean
      checkedAt?: number
      /** The most recent check couldn't reach TMDB (says nothing about the key). */
      unreachable: boolean
    }

export type TmdbSaveResult = { ok: true } | { ok: false; reason: 'invalid' | 'unreachable' }

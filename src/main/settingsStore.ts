import { app } from 'electron'
import { readFileSync } from 'fs'
import { join } from 'path'
import type { AppSettings } from '../shared/types'
import { writeFileAtomic } from './atomicWrite'
import { handle, handleSync } from './ipcGuard'
import { logError } from './logger'

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  volume: 1,
  windowWidth: 900,
  windowHeight: 670,
  liveBufferSeconds: 15
}

// Per-key validators for anything arriving over IPC or read back from disk.
// Unknown keys and wrong-typed values are dropped rather than merged, so a
// renderer bug (or a hand-edited settings.json) can't write garbage that
// main then trusts — e.g. a non-numeric window size handed to BrowserWindow.
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const VALIDATORS: { [K in keyof AppSettings]: (v: unknown) => boolean } = {
  theme: (v) => v === 'light' || v === 'dark' || v === 'system',
  volume: (v) => isFiniteNumber(v) && v >= 0 && v <= 1,
  windowWidth: (v) => isFiniteNumber(v) && v > 0,
  windowHeight: (v) => isFiniteNumber(v) && v > 0,
  liveBufferSeconds: (v) => isFiniteNumber(v) && v > 0
}

export function sanitize(input: unknown): Partial<AppSettings> {
  if (!input || typeof input !== 'object') return {}
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    const validate = VALIDATORS[key as keyof AppSettings]
    if (validate?.(value)) out[key] = value
  }
  return out as Partial<AppSettings>
}

function settingsFilePath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function loadSettings(): AppSettings {
  try {
    const raw = readFileSync(settingsFilePath(), 'utf-8')
    return { ...DEFAULT_SETTINGS, ...sanitize(JSON.parse(raw)) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

// Read once at startup and kept in memory - the main process is
// single-threaded so this never drifts from what's on disk between IPC
// calls. Exposed to the renderer via sendSync (see preload) so settings like
// theme are available before first paint instead of flashing the default.
let settings: AppSettings

type SettingsChangeListener = (changed: Partial<AppSettings>) => void
const changeListeners: SettingsChangeListener[] = []

// Fires on every settings update (from main or the renderer IPC path) with
// just the changed keys, so e.g. window chrome can follow the theme.
export function onSettingsChange(listener: SettingsChangeListener): void {
  changeListeners.push(listener)
}

export function getSettings(): AppSettings {
  return settings
}

// Chains writes onto one another so concurrent updateSettings() calls (the
// volume/resize debounces and a theme change can all land close together)
// never have two writeFile calls in flight at once, which could interleave
// and truncate settings.json. Each write captures its own JSON snapshot at
// call time, so writes land in call order and the last call's data always
// wins.
let writeQueue: Promise<void> = Promise.resolve()

export function updateSettings(partial: Partial<AppSettings>): void {
  settings = { ...settings, ...partial }
  for (const listener of changeListeners) listener(partial)
  const json = JSON.stringify(settings)
  writeQueue = writeQueue
    .then(() => writeFileAtomic(settingsFilePath(), json))
    .catch((err) => {
      logError('Failed to persist settings', err)
    })
}

export function registerSettingsService(): void {
  settings = loadSettings()

  handleSync('settings:get-sync', () => settings)

  handle('settings:set', (_event, partial: unknown) => {
    const valid = sanitize(partial)
    if (Object.keys(valid).length) updateSettings(valid)
  })
}

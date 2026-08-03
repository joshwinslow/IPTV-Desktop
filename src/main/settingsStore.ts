import { app, ipcMain } from 'electron'
import { readFileSync, promises as fs } from 'fs'
import { join } from 'path'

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

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  volume: 1,
  windowWidth: 900,
  windowHeight: 670,
  liveBufferSeconds: 15
}

function settingsFilePath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function loadSettings(): AppSettings {
  try {
    const raw = readFileSync(settingsFilePath(), 'utf-8')
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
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
    .then(() => fs.writeFile(settingsFilePath(), json))
    .catch((err) => {
      console.error('Failed to persist settings', err)
    })
}

export function registerSettingsService(): void {
  settings = loadSettings()

  ipcMain.on('settings:get-sync', (event) => {
    event.returnValue = settings
  })

  ipcMain.handle('settings:set', (_event, partial: Partial<AppSettings>) => {
    updateSettings(partial)
  })
}

import { app, ipcMain } from 'electron'
import { readFileSync, promises as fs } from 'fs'
import { join } from 'path'

export type AppSettings = {
  theme: 'light' | 'dark'
  volume: number
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  volume: 1,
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

export function registerSettingsService(): void {
  settings = loadSettings()

  ipcMain.on('settings:get-sync', (event) => {
    event.returnValue = settings
  })

  ipcMain.handle('settings:set', async (_event, partial: Partial<AppSettings>) => {
    settings = { ...settings, ...partial }
    await fs.writeFile(settingsFilePath(), JSON.stringify(settings))
  })
}

import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { handle } from './ipcGuard'
import { logError, logInfo } from './logger'
import type { UpdateState } from '../shared/types'

// Check shortly after launch (let the window and proxy settle first), then
// every few hours for people who leave the app open.
const FIRST_CHECK_DELAY_MS = 15_000
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

// Self-update works for Windows NSIS installs and AppImages. macOS needs a
// signed app (Squirrel.Mac) so it stays manual until the project has an Apple
// Developer ID - flip this when that lands. The .deb has no updater at all
// (APPIMAGE is only set when running from an AppImage).
function canSelfUpdate(): boolean {
  if (!app.isPackaged) return false
  if (process.platform === 'win32') return true
  if (process.platform === 'linux') return Boolean(process.env.APPIMAGE)
  return false
}

let state: UpdateState = { status: 'unsupported' }
// A manual check surfaces errors; background checks only log them, so a
// flaky network never nags.
let manualCheck = false

function setState(next: UpdateState): void {
  state = next
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('updater:state', state)
  }
}

async function check(manual: boolean): Promise<void> {
  if (!canSelfUpdate()) return
  // Don't restart a check or a download that is already underway or finished.
  if (state.status === 'checking' || state.status === 'downloading' || state.status === 'ready') {
    return
  }
  manualCheck = manual
  setState({ status: 'checking' })
  try {
    await autoUpdater.checkForUpdates()
  } catch (err) {
    // The 'error' event handler below has already reported it.
    logError('Update check failed', err)
  }
}

export function registerUpdater(): void {
  handle('updater:get-state', () => state)
  handle('updater:check', () => check(true))
  handle('updater:install', () => {
    // Only ever user-initiated, so an update never restarts the app
    // mid-playback.
    if (state.status === 'ready') autoUpdater.quitAndInstall()
  })

  if (!canSelfUpdate()) return

  autoUpdater.autoDownload = true
  // If the user ignores the "restart" prompt, the update installs on quit.
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = {
    info: (m: unknown) => logInfo(`[updater] ${String(m)}`),
    warn: (m: unknown) => logInfo(`[updater] ${String(m)}`),
    error: (m: unknown) => logError('[updater]', m),
    debug: () => {}
  }

  setState({ status: 'idle' })

  autoUpdater.on('update-available', (info) => {
    setState({ status: 'downloading', version: info.version, percent: 0 })
  })
  autoUpdater.on('download-progress', (p) => {
    if (state.status === 'downloading') {
      setState({ ...state, percent: Math.round(p.percent) })
    }
  })
  autoUpdater.on('update-not-available', () => {
    setState({ status: 'idle', checkedAt: Date.now() })
  })
  autoUpdater.on('update-downloaded', (info) => {
    setState({ status: 'ready', version: info.version })
  })
  autoUpdater.on('error', (err) => {
    logError('Updater error', err)
    if (manualCheck) {
      setState({ status: 'error', message: err?.message ?? 'Update check failed' })
    } else {
      setState({ status: 'idle' })
    }
  })

  setTimeout(() => void check(false), FIRST_CHECK_DELAY_MS)
  setInterval(() => void check(false), CHECK_INTERVAL_MS).unref()
}

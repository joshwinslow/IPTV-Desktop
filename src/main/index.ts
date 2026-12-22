import { app, shell, BrowserWindow, nativeTheme, session } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { startMediaProxy, stopMediaProxy, getMediaProxyToken } from './mediaProxy'
import { registerEpgService } from './epgService'
import { registerCredentialsService } from './credentialsStore'
import {
  registerSettingsService,
  getSettings,
  updateSettings,
  onSettingsChange
} from './settingsStore'
import { registerUpdater } from './updater'
import { registerTmdbService } from './tmdbService'
import { initLogger, registerLogsService, logError } from './logger'
import { handleSync, isAppUrl, setAppUrl } from './ipcGuard'

initLogger()

// A second launch of the packaged app focuses the existing window instead of
// starting another copy (two copies would race on settings.json and
// credentials.enc). Dev is exempt: the verify workflow deliberately runs a
// second instance alongside the user's.
const isSecondInstance = app.isPackaged && !app.requestSingleInstanceLock()
if (isSecondInstance) app.quit()

// Mirrors the renderer theme tokens in globals.css. The renderer chrome is
// translucent glass, but the Windows titleBarOverlay needs an opaque color —
// use the glass tint composited over the ambient background's top color.
// `background` is --background. Keep in sync if those change.
const THEME_COLORS = {
  light: { titlebar: '#f4f6fb', symbol: '#1d1d1f', background: '#f0f2f7' },
  dark: { titlebar: '#12141c', symbol: '#f2f3f7', background: '#0d0e13' }
} as const

// The effective palette after 'system' is resolved against the OS appearance.
// Only valid once nativeTheme.themeSource has been set from settings.
function themeColors(): (typeof THEME_COLORS)[keyof typeof THEME_COLORS] {
  return THEME_COLORS[nativeTheme.shouldUseDarkColors ? 'dark' : 'light']
}

function createWindow(): void {
  const { windowWidth, windowHeight } = getSettings()
  const colors = themeColors()

  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: colors.background,
    // Hide the native titlebar and let the renderer draw a slim strip in its
    // place (see Layout.tsx) so the bar's color always matches the app
    // header's theme. macOS keeps its traffic lights (centered in the strip),
    // Windows gets a color-matched controls overlay of the same height (the
    // renderer's strip is drawn a few px taller than this so its border
    // isn't clipped by the opaque overlay buttons). Linux keeps its native
    // frame since it has no controls overlay.
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 14, y: 10 } }
      : {}),
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: { color: colors.titlebar, symbolColor: colors.symbol, height: 32 }
        }
      : {}),
    ...(process.platform !== 'darwin' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // The preload only needs contextBridge + ipcRenderer (both available
      // to sandboxed preloads), so the renderer gets Chromium's full OS-level
      // sandbox. Keep it that way: a preload that needs a node_modules
      // import or Node built-ins would have to move that work into main.
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  // Persist the window size (debounced) so the app reopens at the same size.
  // Maximized/fullscreen dimensions are skipped so the remembered size stays
  // the "normal" windowed one.
  let resizeSaveTimer: NodeJS.Timeout | undefined
  mainWindow.on('resize', () => {
    clearTimeout(resizeSaveTimer)
    resizeSaveTimer = setTimeout(() => {
      if (mainWindow.isDestroyed() || mainWindow.isMaximized() || mainWindow.isFullScreen()) return
      const [width, height] = mainWindow.getSize()
      updateSettings({ windowWidth: width, windowHeight: height })
    }, 500)
  })

  // Swipe-to-navigate. The renderer's hash history lives in the webContents
  // navigation stack, so driving it from here lands on the router's popstate
  // handling. Two-finger swipes never emit this event — they arrive in the
  // renderer as wheel events (see renderer lib/gestureNavigation.ts); this
  // fires only when macOS "Swipe between pages" is set to three fingers.
  mainWindow.on('swipe', (_event, direction) => {
    const nav = mainWindow.webContents.navigationHistory
    if (direction === 'left' && nav.canGoBack()) nav.goBack()
    else if (direction === 'right' && nav.canGoForward()) nav.goForward()
  })

  // Mouse back/forward side buttons on Windows/Linux (macOS delivers these to
  // the renderer as button-3/4 mouse events instead).
  mainWindow.on('app-command', (_event, command) => {
    const nav = mainWindow.webContents.navigationHistory
    if (command === 'browser-backward' && nav.canGoBack()) nav.goBack()
    else if (command === 'browser-forward' && nav.canGoForward()) nav.goForward()
  })

  // Links that open a new window go to the system browser — web links only,
  // never file:, custom-protocol or other handler URLs.
  mainWindow.webContents.setWindowOpenHandler((details) => {
    const protocol = URL.canParse(details.url) ? new URL(details.url).protocol : ''
    if (protocol === 'http:' || protocol === 'https:') shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // The window only ever shows the app itself. A remote page loaded here
  // would get window.api — including getSources(), i.e. the saved
  // credentials. Hash-route changes don't fire this event.
  mainWindow.webContents.on('will-navigate', (event) => {
    if (!isAppUrl(event.url)) event.preventDefault()
  })

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logError(`Renderer process gone: ${details.reason}`)
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    setAppUrl({ devOrigin: new URL(process.env['ELECTRON_RENDERER_URL']).origin })
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    const indexPath = join(__dirname, '../renderer/index.html')
    setAppUrl({ fileUrl: pathToFileURL(indexPath).href })
    mainWindow.loadFile(indexPath)
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  if (isSecondInstance) return

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.joshwinslow.iptvdesktop')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Local ffmpeg proxy: live channels whose Dolby audio Chromium can't decode,
  // and VOD titles in containers it can't demux at all (.mkv).
  // ffmpeg fetches with the same user agent as the renderer's hls.js — a
  // panel CDN refused ffmpeg's default one (see ffmpegArgs.ts).
  const mediaProxyPort = await startMediaProxy(session.defaultSession.getUserAgent())
  handleSync('media-proxy-port', () => mediaProxyPort)
  handleSync('media-proxy-token', () => getMediaProxyToken())
  handleSync('app:get-version', () => app.getVersion())

  // Nothing in the app needs camera, mic, location, notifications etc.;
  // only the player's fullscreen button asks for anything.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'fullscreen')
  })

  // Xtream panels are called straight from the renderer (player_api fetches,
  // hls.js playlist/segment XHRs), and not every panel sends CORS headers —
  // one of the test panels sends none, so Chromium discards its perfectly good 200s and
  // everything surfaces as "Failed to fetch". A desktop client shouldn't be
  // bound by a browser-only policy, so fill in Access-Control-Allow-Origin on
  // fetch/XHR responses that lack it. Responses that already carry one are
  // left alone (a duplicate header is itself a CORS failure).
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = details.responseHeaders ?? {}
    const hasAcao = Object.keys(headers).some(
      (k) => k.toLowerCase() === 'access-control-allow-origin'
    )
    if (details.resourceType !== 'xhr' || hasAcao) {
      callback({})
      return
    }
    callback({ responseHeaders: { ...headers, 'Access-Control-Allow-Origin': ['*'] } })
  })

  registerEpgService()
  registerCredentialsService()
  registerSettingsService()
  registerLogsService()
  registerUpdater()
  registerTmdbService()

  // Keep the native window chrome (titlebar overlay, dialogs, menus) in sync
  // with the app theme. Settings changes just steer themeSource; the actual
  // recoloring hangs off nativeTheme 'updated' so it also fires when the OS
  // switches appearance while the theme is set to 'system'.
  nativeTheme.themeSource = getSettings().theme
  onSettingsChange(({ theme }) => {
    if (theme) nativeTheme.themeSource = theme
  })
  nativeTheme.on('updated', () => {
    const colors = themeColors()
    for (const win of BrowserWindow.getAllWindows()) {
      win.setBackgroundColor(colors.background)
      if (process.platform === 'win32') {
        win.setTitleBarOverlay({ color: colors.titlebar, symbolColor: colors.symbol })
      }
    }
  })

  createWindow()

  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('will-quit', () => {
  stopMediaProxy()
})

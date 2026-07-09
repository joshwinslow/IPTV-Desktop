import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { startAudioProxy, stopAudioProxy } from './audioProxy'
import { registerEpgService } from './epgService'
import { registerCredentialsService } from './credentialsStore'
import { registerSettingsService, getSettings, updateSettings } from './settingsStore'
import { initLogger, registerLogsService, logError } from './logger'

initLogger()

function createWindow(): void {
  const { windowWidth, windowHeight } = getSettings()

  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: windowWidth,
    height: windowHeight,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform !== 'darwin' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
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

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logError(`Renderer process gone: ${details.reason}`)
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(async () => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.joshwinslow.iptvdesktop')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  // Local ffmpeg proxy for streams whose Dolby audio Chromium can't decode
  const audioProxyPort = await startAudioProxy()
  ipcMain.on('audio-proxy-port', (event) => {
    event.returnValue = audioProxyPort
  })

  registerEpgService()
  registerCredentialsService()
  registerSettingsService()
  registerLogsService()

  createWindow()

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
  stopAudioProxy()
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.

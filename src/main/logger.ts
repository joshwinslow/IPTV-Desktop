import { app, ipcMain, shell } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'fs'
import { dirname, join } from 'path'

// File-based logging so beta testers have something concrete to send back
// when the app misbehaves - console output isn't visible in a packaged app.

const MAX_LOG_BYTES = 2 * 1024 * 1024

function logFilePath(): string {
  return join(app.getPath('userData'), 'logs', 'app.log')
}

function rotateIfNeeded(file: string): void {
  try {
    if (statSync(file).size > MAX_LOG_BYTES) {
      renameSync(file, `${file}.old`)
    }
  } catch {
    // no existing file to rotate
  }
}

function writeLine(level: string, message: string): void {
  const file = logFilePath()
  try {
    const dir = dirname(file)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    rotateIfNeeded(file)
    appendFileSync(file, `[${new Date().toISOString()}] [${level}] ${message}\n`)
  } catch {
    // best effort - if the disk write fails there's nowhere left to report it
  }
}

export function logInfo(message: string): void {
  writeLine('INFO', message)
}

export function logError(message: string, err?: unknown): void {
  const detail = err instanceof Error ? `${err.message}\n${err.stack}` : err ? String(err) : ''
  writeLine('ERROR', detail ? `${message}\n${detail}` : message)
}

export function getLogFilePath(): string {
  return logFilePath()
}

export function initLogger(): void {
  process.on('uncaughtException', (err) => {
    logError('Uncaught exception in main process', err)
  })
  process.on('unhandledRejection', (reason) => {
    logError('Unhandled rejection in main process', reason)
  })
  logInfo(`App starting - version ${app.getVersion()}, platform ${process.platform}`)
}

export function registerLogsService(): void {
  ipcMain.handle(
    'logs:report-renderer-error',
    (_event, payload: { message: string; stack?: string }) => {
      logError(`Renderer error: ${payload.message}`, payload.stack)
    }
  )
  ipcMain.handle('logs:open-folder', () => {
    shell.showItemInFolder(logFilePath())
  })
  ipcMain.handle('logs:get-path', () => logFilePath())
}

import { app, shell } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'fs'
import { dirname, join } from 'path'
import { handle } from './ipcGuard'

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

// Xtream puts credentials in stream paths (/live/<user>/<pass>/123.ts) and
// query strings (player_api.php?username=…&password=…), and ffmpeg's stderr
// and renderer error messages both echo URLs. Users are asked to send this
// file back, so mask both forms before anything is written.
export function redact(message: string): string {
  return message
    .replace(/\/(live|movie|series)\/[^/\s]+\/[^/\s]+\//g, '/$1/***/***/')
    .replace(/\b(username|password|api_key)=[^&\s"']*/gi, '$1=***')
    .replace(/\bBearer\s+[\w.-]+/g, 'Bearer ***')
}

function writeLine(level: string, message: string): void {
  const file = logFilePath()
  try {
    const dir = dirname(file)
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    rotateIfNeeded(file)
    appendFileSync(file, `[${new Date().toISOString()}] [${level}] ${redact(message)}\n`)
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
  handle('logs:report-renderer-error', (_event, payload: { message: string; stack?: string }) => {
    logError(`Renderer error: ${String(payload?.message).slice(0, 2000)}`, payload?.stack)
  })
  handle('logs:open-folder', () => {
    shell.showItemInFolder(logFilePath())
  })
}

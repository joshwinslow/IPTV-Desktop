import { app, safeStorage } from 'electron'
import { randomUUID } from 'crypto'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { XtreamSource } from '../shared/types'
import { writeFileAtomic } from './atomicWrite'
import { handle } from './ipcGuard'
import { logError } from './logger'

// Xtream sources are encrypted with Electron's safeStorage (Windows
// DPAPI / macOS Keychain / libsecret) before ever touching disk, so the
// blob at rest is unreadable outside the OS account that created it -
// unlike the old plaintext localStorage entries this replaces.

// Pre-multi-source shape, kept only to migrate a blob written before this
// feature existed into a one-element sources array.
type LegacyXtreamCredentials = {
  baseUrl: string
  username: string
  password: string
}

const MAX_SOURCES = 50
const MAX_FIELD_LENGTH = 2000
const SOURCE_FIELDS = ['id', 'name', 'baseUrl', 'username', 'password'] as const

function credentialsFilePath(): string {
  return join(app.getPath('userData'), 'credentials.enc')
}

function isLegacyShape(parsed: unknown): parsed is LegacyXtreamCredentials {
  return !!parsed && typeof parsed === 'object' && 'baseUrl' in parsed && !('sources' in parsed)
}

/**
 * Validates a `sources:save` payload. Throws rather than dropping bad
 * entries: a partial save would silently delete the sources it skipped.
 */
export function validateSources(input: unknown): XtreamSource[] {
  if (!Array.isArray(input) || input.length > MAX_SOURCES) {
    throw new Error('Invalid sources payload')
  }
  return input.map((entry) => {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid source')
    const source = {} as XtreamSource
    for (const field of SOURCE_FIELDS) {
      const value = (entry as Record<string, unknown>)[field]
      if (typeof value !== 'string' || value.length > MAX_FIELD_LENGTH) {
        throw new Error(`Invalid source field: ${field}`)
      }
      source[field] = value
    }
    const protocol = URL.canParse(source.baseUrl) ? new URL(source.baseUrl).protocol : ''
    if (protocol !== 'http:' && protocol !== 'https:') {
      throw new Error('Source URL must be http or https')
    }
    return source
  })
}

async function readSources(): Promise<XtreamSource[]> {
  let encrypted: Buffer
  try {
    encrypted = await fs.readFile(credentialsFilePath())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }

  // Returning [] here would show first-run setup, and the next save would
  // overwrite a blob that's probably fine (e.g. the keychain was briefly
  // locked). Throw instead: Layout shows a retryable error.
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error('OS-level secure storage is unavailable, so saved sources cannot be read.')
  }

  let parsed: unknown
  let shouldReEncrypt = false
  try {
    // Async decrypt also reads blobs written by the old sync encryptString.
    let decrypted = await safeStorage.decryptStringAsync(encrypted)
    if (decrypted.shouldReEncrypt) {
      // Key rotated or a stronger key exists: Electron says to decrypt again
      // for the plaintext under the new key, then re-save below.
      shouldReEncrypt = true
      decrypted = await safeStorage.decryptStringAsync(encrypted)
    }
    parsed = JSON.parse(decrypted.result)
  } catch (err) {
    // Blob is corrupt or was encrypted under a different OS key (e.g. moved
    // from another machine). Treat as absent so the app stays usable, but keep
    // a copy first — the next save overwrites the original.
    logError('Failed to decrypt saved sources; kept a copy as credentials.enc.bak', err)
    await fs.copyFile(credentialsFilePath(), `${credentialsFilePath()}.bak`).catch((copyErr) => {
      logError('Failed to back up unreadable credentials.enc', copyErr)
    })
    return []
  }

  if (isLegacyShape(parsed)) {
    const migrated: XtreamSource[] = [{ id: randomUUID(), name: '', ...parsed }]
    await writeSources(migrated)
    return migrated
  }

  const sources = (parsed as { sources?: XtreamSource[] })?.sources
  const result = Array.isArray(sources) ? sources : []
  if (shouldReEncrypt) {
    await writeSources(result).catch((err) => logError('Failed to re-encrypt saved sources', err))
  }
  return result
}

// Saves run one at a time, in call order, so two quick edits can't race
// each other's rename. Unlike settings, a failure reaches the caller — the
// source form has to know its save didn't land.
let writeQueue: Promise<void> = Promise.resolve()

function writeSources(sources: XtreamSource[]): Promise<void> {
  const write = writeQueue.then(async () => {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) {
      throw new Error(
        'OS-level secure storage is unavailable, so sources cannot be saved securely.'
      )
    }
    const encrypted = await safeStorage.encryptStringAsync(JSON.stringify({ sources }))
    await writeFileAtomic(credentialsFilePath(), encrypted)
  })
  writeQueue = write.catch(() => {})
  return write
}

export function registerCredentialsService(): void {
  handle('sources:get', () => readSources())
  handle('sources:save', (_event, sources: unknown) => writeSources(validateSources(sources)))
}

import { app, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { TmdbKeyStatus, TmdbSaveResult } from '../shared/types'
import { writeFileAtomic } from './atomicWrite'
import { handle } from './ipcGuard'
import { logError } from './logger'
import { authHeaders, classifyAuthResponse, validateTmdbKeyInput, withKey } from './tmdbKey'

// TMDB integration (docs/plans/genres-and-ratings.md, Part 1). For now this
// holds the user's API key; the discover crawl lands here next.
//
// The key is the user's own, encrypted with safeStorage like source
// credentials, and never sent to the renderer: the Settings card only sends a
// key *in* (save) and gets a status back.

const API = 'https://api.themoviedb.org/3'
const REQUEST_TIMEOUT_MS = 10_000

type StoredKey = {
  key: string
  /** Last time TMDB accepted the key. */
  validAt?: number
  /** Set when TMDB answered 401 to a request made with this key. */
  invalidAt?: number
}

function keyFilePath(): string {
  return join(app.getPath('userData'), 'tmdb-key.enc')
}

// undefined = not read from disk yet; null = no key saved.
let stored: StoredKey | null | undefined
// Not persisted: "TMDB was unreachable" only describes the last attempt.
let lastCheckUnreachable = false

async function readKey(): Promise<StoredKey | null> {
  if (stored !== undefined) return stored
  let encrypted: Buffer
  try {
    encrypted = await fs.readFile(keyFilePath())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') logError('Failed to read TMDB key', err)
    return (stored = null)
  }
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
    const decrypted = await safeStorage.decryptStringAsync(encrypted)
    const parsed = JSON.parse(decrypted.result) as StoredKey
    stored = typeof parsed?.key === 'string' && parsed.key ? parsed : null
    if (stored && decrypted.shouldReEncrypt) await writeKey(stored)
  } catch (err) {
    // An unreadable key is just "no key": it's optional and easy to re-enter.
    logError('Failed to decrypt TMDB key; treating it as unset', err)
    stored = null
  }
  return stored
}

async function writeKey(value: StoredKey): Promise<void> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    throw new Error('OS-level secure storage is unavailable, so the key cannot be saved securely.')
  }
  const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(value))
  await writeFileAtomic(keyFilePath(), encrypted)
  stored = value
}

async function clearKey(): Promise<void> {
  await fs.rm(keyFilePath(), { force: true })
  stored = null
  lastCheckUnreachable = false
}

/** One `/authentication` request: TMDB's documented way to check a key. */
async function checkKey(key: string): Promise<'valid' | 'invalid' | 'unreachable'> {
  try {
    const response = await fetch(withKey(`${API}/authentication`, key), {
      headers: authHeaders(key),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    return classifyAuthResponse(response.status)
  } catch {
    return 'unreachable'
  }
}

async function status(): Promise<TmdbKeyStatus> {
  const current = await readKey()
  if (!current) return { hasKey: false }
  return {
    hasKey: true,
    // An invalid verdict newer than the last success wins.
    valid:
      current.invalidAt && (current.validAt ?? 0) < current.invalidAt ? false : !!current.validAt,
    checkedAt: Math.max(current.validAt ?? 0, current.invalidAt ?? 0) || undefined,
    unreachable: lastCheckUnreachable
  }
}

async function saveKey(input: unknown): Promise<TmdbSaveResult> {
  const key = validateTmdbKeyInput(input)
  const verdict = await checkKey(key)
  // Only a key TMDB accepted is stored, so a saved key always worked once.
  if (verdict !== 'valid') return { ok: false, reason: verdict }
  await writeKey({ key, validAt: Date.now() })
  lastCheckUnreachable = false
  return { ok: true }
}

async function testKey(): Promise<TmdbKeyStatus> {
  const current = await readKey()
  if (!current) return status()
  const verdict = await checkKey(current.key)
  // Unreachable isn't a verdict on the key: keep the last one.
  lastCheckUnreachable = verdict === 'unreachable'
  if (verdict === 'valid') await writeKey({ key: current.key, validAt: Date.now() })
  if (verdict === 'invalid') await writeKey({ ...current, invalidAt: Date.now() })
  return status()
}

export function registerTmdbService(): void {
  handle('tmdb:get-status', () => status())
  handle('tmdb:save-key', (_event, key: unknown) => saveKey(key))
  handle('tmdb:test-key', () => testKey())
  handle('tmdb:clear-key', () => clearKey())
}

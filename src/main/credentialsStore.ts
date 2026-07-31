import { app, ipcMain, safeStorage } from 'electron'
import { randomUUID } from 'crypto'
import { promises as fs } from 'fs'
import { join } from 'path'

// Xtream sources are encrypted with Electron's safeStorage (Windows
// DPAPI / macOS Keychain / libsecret) before ever touching disk, so the
// blob at rest is unreadable outside the OS account that created it -
// unlike the old plaintext localStorage entries this replaces.

export type XtreamSource = {
  id: string
  // Optional common name the user gives the source, used throughout the app
  // instead of the raw URL. Empty string when unset.
  name: string
  baseUrl: string
  username: string
  password: string
}

// Pre-multi-source shape, kept only to migrate a blob written before this
// feature existed into a one-element sources array.
type LegacyXtreamCredentials = {
  baseUrl: string
  username: string
  password: string
}

function credentialsFilePath(): string {
  return join(app.getPath('userData'), 'credentials.enc')
}

function isLegacyShape(parsed: unknown): parsed is LegacyXtreamCredentials {
  return !!parsed && typeof parsed === 'object' && 'baseUrl' in parsed && !('sources' in parsed)
}

async function readSources(): Promise<XtreamSource[]> {
  let encrypted: Buffer
  try {
    encrypted = await fs.readFile(credentialsFilePath())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }

  if (!safeStorage.isEncryptionAvailable()) {
    console.error('safeStorage encryption unavailable; cannot decrypt saved sources')
    return []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(safeStorage.decryptString(encrypted))
  } catch (err) {
    // Blob is corrupt or was encrypted under a different OS key (e.g. moved
    // from another machine) - treat as absent rather than crashing the app
    console.error('Failed to decrypt saved sources', err)
    return []
  }

  if (isLegacyShape(parsed)) {
    const migrated: XtreamSource[] = [{ id: randomUUID(), name: '', ...parsed }]
    await writeSources(migrated)
    return migrated
  }

  const sources = (parsed as { sources?: XtreamSource[] })?.sources
  return Array.isArray(sources) ? sources : []
}

async function writeSources(sources: XtreamSource[]): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('OS-level secure storage is unavailable, so sources cannot be saved securely.')
  }
  const encrypted = safeStorage.encryptString(JSON.stringify({ sources }))
  await fs.writeFile(credentialsFilePath(), encrypted)
}

export function registerCredentialsService(): void {
  ipcMain.handle('sources:get', () => readSources())
  ipcMain.handle('sources:save', (_event, sources: XtreamSource[]) => writeSources(sources))
}

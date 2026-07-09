import { app, ipcMain, safeStorage } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'

// Xtream credentials are encrypted with Electron's safeStorage (Windows
// DPAPI / macOS Keychain / libsecret) before ever touching disk, so the
// blob at rest is unreadable outside the OS account that created it -
// unlike the old plaintext localStorage entries this replaces.

export type XtreamCredentials = {
  baseUrl: string
  username: string
  password: string
}

function credentialsFilePath(): string {
  return join(app.getPath('userData'), 'credentials.enc')
}

async function readCredentials(): Promise<XtreamCredentials | null> {
  let encrypted: Buffer
  try {
    encrypted = await fs.readFile(credentialsFilePath())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }

  if (!safeStorage.isEncryptionAvailable()) {
    console.error('safeStorage encryption unavailable; cannot decrypt saved credentials')
    return null
  }

  try {
    return JSON.parse(safeStorage.decryptString(encrypted)) as XtreamCredentials
  } catch (err) {
    // Blob is corrupt or was encrypted under a different OS key (e.g. moved
    // from another machine) - treat as absent rather than crashing the app
    console.error('Failed to decrypt saved credentials', err)
    return null
  }
}

async function writeCredentials(creds: XtreamCredentials): Promise<void> {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('OS-level secure storage is unavailable, so credentials cannot be saved securely.')
  }
  const encrypted = safeStorage.encryptString(JSON.stringify(creds))
  await fs.writeFile(credentialsFilePath(), encrypted)
}

async function clearCredentials(): Promise<void> {
  try {
    await fs.unlink(credentialsFilePath())
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
  }
}

export function registerCredentialsService(): void {
  ipcMain.handle('credentials:get', () => readCredentials())
  ipcMain.handle('credentials:save', (_event, creds: XtreamCredentials) => writeCredentials(creds))
  ipcMain.handle('credentials:clear', () => clearCredentials())
}

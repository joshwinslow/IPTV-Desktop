import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'

// Every IPC channel (credentials included) is meant for this app's own
// renderer only. The window is locked to that page (see the will-navigate
// handler in index.ts), and this is the second layer: a frame that somehow
// ends up on any other URL — a remote page, an injected iframe — gets
// nothing back.

let appUrl: { devOrigin: string } | { fileUrl: string } | null = null

/** Called once from createWindow with whatever the window is about to load. */
export function setAppUrl(url: { devOrigin: string } | { fileUrl: string }): void {
  appUrl = url
}

/**
 * Whether `url` is this app's own page. Hash changes are ignored (the router
 * uses hash history); in dev any path on the Vite server's origin counts, in
 * production only the bundled index.html.
 */
export function isAppUrl(
  url: string | undefined,
  allowed: { devOrigin: string } | { fileUrl: string } | null = appUrl
): boolean {
  if (!url || !allowed) return false
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if ('devOrigin' in allowed) return parsed.origin === allowed.devOrigin
  parsed.hash = ''
  parsed.search = ''
  return parsed.href === allowed.fileUrl
}

export function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return isAppUrl(event.senderFrame?.url)
}

/** `ipcMain.handle`, rejecting calls from anything but the app's own page. */
export function handle<Args extends unknown[], R>(
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: Args) => R
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedSender(event)) throw new Error(`Untrusted IPC sender for ${channel}`)
    return fn(event, ...(args as Args))
  })
}

/** `ipcMain.on` for sendSync channels; untrusted senders get `null`. */
export function handleSync(channel: string, fn: () => unknown): void {
  ipcMain.on(channel, (event) => {
    event.returnValue = isTrustedSender(event) ? fn() : null
  })
}

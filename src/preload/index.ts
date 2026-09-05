import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

type XtreamSource = {
  id: string
  name: string
  baseUrl: string
  username: string
  password: string
}

type AppSettings = {
  theme: 'light' | 'dark' | 'system'
  volume: number
  windowWidth: number
  windowHeight: number
  liveBufferSeconds: number
}

// Custom APIs for renderer
const api = {
  mediaProxyPort: ipcRenderer.sendSync('media-proxy-port') as number,
  mediaProxyToken: ipcRenderer.sendSync('media-proxy-token') as string,
  // Read synchronously at preload time so settings like theme are available
  // before the renderer's first paint instead of flashing the default.
  initialSettings: ipcRenderer.sendSync('settings:get-sync') as AppSettings,
  updateSettings: (partial: Partial<AppSettings>): Promise<void> =>
    ipcRenderer.invoke('settings:set', partial),
  getEpgPrograms: (request: {
    baseUrl: string
    username: string
    password: string
    channelIds: string[]
    windowStart?: number
    windowEnd?: number
  }) => ipcRenderer.invoke('epg:get-programs', request),
  getSources: (): Promise<XtreamSource[]> => ipcRenderer.invoke('sources:get'),
  saveSources: (sources: XtreamSource[]): Promise<void> =>
    ipcRenderer.invoke('sources:save', sources),
  reportRendererError: (message: string, stack?: string): Promise<void> =>
    ipcRenderer.invoke('logs:report-renderer-error', { message, stack }),
  openLogsFolder: (): Promise<void> => ipcRenderer.invoke('logs:open-folder'),
  getLogFilePath: (): Promise<string> => ipcRenderer.invoke('logs:get-path')
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}

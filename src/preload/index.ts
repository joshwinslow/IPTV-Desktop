import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  EpgProgram,
  EpgRequest,
  TmdbCategoryDef,
  TmdbGenre,
  TmdbKeyStatus,
  TmdbKind,
  TmdbResult,
  TmdbSaveResult,
  TmdbSearchResult,
  TmdbSearchType,
  UpdateState,
  XtreamSource
} from '../shared/types'

// Runs sandboxed (see webPreferences in main/index.ts): only `electron` can be
// imported here, and `process` is a limited stand-in with no Node APIs.
const api = {
  // The renderer only ever needs the platform (for the custom titlebar), so
  // expose that alone rather than a general-purpose IPC/process bridge.
  platform: process.platform,
  // From package.json via app.getVersion(); fixed for the life of the process.
  appVersion: ipcRenderer.sendSync('app:get-version') as string,
  mediaProxyPort: ipcRenderer.sendSync('media-proxy-port') as number,
  mediaProxyToken: ipcRenderer.sendSync('media-proxy-token') as string,
  // Read synchronously at preload time so settings like theme are available
  // before the renderer's first paint instead of flashing the default.
  initialSettings: ipcRenderer.sendSync('settings:get-sync') as AppSettings,
  updateSettings: (partial: Partial<AppSettings>): Promise<void> =>
    ipcRenderer.invoke('settings:set', partial),
  getEpgPrograms: (request: EpgRequest): Promise<Record<string, EpgProgram[]>> =>
    ipcRenderer.invoke('epg:get-programs', request),
  getSources: (): Promise<XtreamSource[]> => ipcRenderer.invoke('sources:get'),
  saveSources: (sources: XtreamSource[]): Promise<void> =>
    ipcRenderer.invoke('sources:save', sources),
  reportRendererError: (message: string, stack?: string): Promise<void> =>
    ipcRenderer.invoke('logs:report-renderer-error', { message, stack }),
  getUpdateState: (): Promise<UpdateState> => ipcRenderer.invoke('updater:get-state'),
  checkForUpdates: (): Promise<void> => ipcRenderer.invoke('updater:check'),
  installUpdate: (): Promise<void> => ipcRenderer.invoke('updater:install'),
  onUpdateState: (callback: (state: UpdateState) => void): (() => void) => {
    const listener = (_event: unknown, state: UpdateState): void => callback(state)
    ipcRenderer.on('updater:state', listener)
    return () => ipcRenderer.removeListener('updater:state', listener)
  },
  openLogsFolder: (): Promise<void> => ipcRenderer.invoke('logs:open-folder'),
  // The key only travels renderer → main; status comes back without it.
  getTmdbStatus: (): Promise<TmdbKeyStatus> => ipcRenderer.invoke('tmdb:get-status'),
  saveTmdbKey: (key: string): Promise<TmdbSaveResult> => ipcRenderer.invoke('tmdb:save-key', key),
  testTmdbKey: (): Promise<TmdbKeyStatus> => ipcRenderer.invoke('tmdb:test-key'),
  clearTmdbKey: (): Promise<void> => ipcRenderer.invoke('tmdb:clear-key'),
  getTmdbCategory: (def: TmdbCategoryDef): Promise<TmdbResult[]> =>
    ipcRenderer.invoke('tmdb:get-category', def),
  getTmdbGenres: (kind: TmdbKind): Promise<TmdbGenre[]> =>
    ipcRenderer.invoke('tmdb:get-genres', kind),
  searchTmdb: (type: TmdbSearchType, query: string): Promise<TmdbSearchResult[]> =>
    ipcRenderer.invoke('tmdb:search', type, query)
}

export type Api = typeof api

contextBridge.exposeInMainWorld('api', api)

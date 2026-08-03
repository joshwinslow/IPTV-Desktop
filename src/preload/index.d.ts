import { ElectronAPI } from '@electron-toolkit/preload'

export type EpgProgram = {
  start_timestamp: number
  stop_timestamp: number
  title: string
  description: string
}

export type XtreamSource = {
  id: string
  name: string
  baseUrl: string
  username: string
  password: string
}

export type AppSettings = {
  theme: 'light' | 'dark' | 'system'
  volume: number
  windowWidth: number
  windowHeight: number
  liveBufferSeconds: number
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      audioProxyPort: number
      audioProxyToken: string
      initialSettings: AppSettings
      updateSettings: (partial: Partial<AppSettings>) => Promise<void>
      getEpgPrograms: (request: {
        baseUrl: string
        username: string
        password: string
        channelIds: string[]
        windowStart?: number
        windowEnd?: number
      }) => Promise<Record<string, EpgProgram[]>>
      getSources: () => Promise<XtreamSource[]>
      saveSources: (sources: XtreamSource[]) => Promise<void>
      reportRendererError: (message: string, stack?: string) => Promise<void>
      openLogsFolder: () => Promise<void>
      getLogFilePath: () => Promise<string>
    }
  }
}

import { ElectronAPI } from '@electron-toolkit/preload'

export type EpgProgram = {
  channel_id: string
  start_timestamp: number
  stop_timestamp: number
  title: string
  description: string
}

export type XtreamCredentials = {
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
      getCredentials: () => Promise<XtreamCredentials | null>
      saveCredentials: (creds: XtreamCredentials) => Promise<void>
      clearCredentials: () => Promise<void>
      reportRendererError: (message: string, stack?: string) => Promise<void>
      openLogsFolder: () => Promise<void>
      getLogFilePath: () => Promise<string>
    }
  }
}

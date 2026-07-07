import { ElectronAPI } from '@electron-toolkit/preload'

export type EpgProgram = {
  channel_id: string
  start_timestamp: number
  stop_timestamp: number
  title: string
  description: string
}

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      audioProxyPort: number
      getEpgPrograms: (request: {
        baseUrl: string
        username: string
        password: string
        channelIds: string[]
      }) => Promise<Record<string, EpgProgram[]>>
    }
  }
}

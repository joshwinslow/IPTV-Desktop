const LS_SERVER_URL = 'lumina-server-url'
const LS_USERNAME = 'lumina-username'
const LS_PASSWORD = 'lumina-password'

export class NoCredentialsError extends Error {
  constructor() {
    super('No credentials configured. Please go to Settings.')
    this.name = 'NoCredentialsError'
  }
}

function getCredentials(): { baseUrl: string; username: string; password: string } {
  const baseUrl = localStorage.getItem(LS_SERVER_URL)
  const username = localStorage.getItem(LS_USERNAME)
  const password = localStorage.getItem(LS_PASSWORD)

  if (!baseUrl || !username || !password) {
    throw new NoCredentialsError()
  }

  // Strip trailing slashes so `${baseUrl}/player_api.php` never produces `//`,
  // which the server 404s without CORS headers
  return { baseUrl: baseUrl.replace(/\/+$/, ''), username, password }
}

function buildApiUrl(action: string, extra?: Record<string, string>): string {
  const { baseUrl, username, password } = getCredentials()
  const url = new URL(`${baseUrl}/player_api.php`)
  url.searchParams.set('username', username)
  url.searchParams.set('password', password)
  url.searchParams.set('action', action)
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      url.searchParams.set(k, v)
    }
  }
  return url.toString()
}

export type Category = {
  category_id: string
  category_name: string
}

export const getAllCategories = async (): Promise<Array<Category>> => {
  const url = buildApiUrl('get_live_categories')
  const response = await fetch(url, { method: 'GET' })
  if (!response.ok) throw new Error('Unable to fetch all categories')
  return response.json() as Promise<Array<Category>>
}

export type Stream = {
  num: number
  name: string
  stream_type: string
  stream_id: number
  stream_icon: string
  epg_channel_id: string
  added: string
  is_adult: string
  category_id: string
  custom_sid: string
  tv_archive: number
  direct_source: string
  tv_archive_duration: number
}

export const getStreamsByCategory = async (categoryId: string): Promise<Array<Stream>> => {
  const url = buildApiUrl('get_live_streams', { category_id: categoryId })
  const response = await fetch(url, { method: 'GET' })
  if (!response.ok) throw new Error(`Unable to fetch streams for category ${categoryId}`)
  return response.json() as Promise<Array<Stream>>
}

export type ElectonicProgramGuide = {
  id: string
  epg_id: string
  channel_id: string
  start: string
  end: string
  lang: string
  title: string
  description: string
  start_timestamp: number
  stop_timestamp: number
  now_playing: number
  has_archive: number
  start_date: Date
  end_date: Date
}

// The whole guide comes from one xmltv.php download parsed and cached in the
// main process — per-stream player_api EPG calls 503 past ~12 concurrent
// requests on this panel. Keyed by epg_channel_id, not stream_id.
export const getBulkElectronicProgramGuide = async (
  channelIds: string[],
): Promise<Record<string, Array<ElectonicProgramGuide>>> => {
  const { baseUrl, username, password } = getCredentials()
  const byChannel = await window.api.getEpgPrograms({ baseUrl, username, password, channelIds })

  const now = Date.now() / 1000
  const result: Record<string, Array<ElectonicProgramGuide>> = {}
  for (const [channelId, programs] of Object.entries(byChannel)) {
    result[channelId] = programs.map((p) => ({
      id: `${channelId}-${p.start_timestamp}`,
      epg_id: '',
      channel_id: channelId,
      start: '',
      end: '',
      lang: '',
      title: p.title,
      description: p.description,
      start_timestamp: p.start_timestamp,
      stop_timestamp: p.stop_timestamp,
      now_playing: p.start_timestamp <= now && now < p.stop_timestamp ? 1 : 0,
      has_archive: 0,
      start_date: new Date(p.start_timestamp * 1000),
      end_date: new Date(p.stop_timestamp * 1000),
    }))
  }
  return result
}

export function getStreamUrl(streamId: number): string {
  const { baseUrl, username, password } = getCredentials()
  return `${baseUrl}/live/${username}/${password}/${streamId}.m3u8`
}

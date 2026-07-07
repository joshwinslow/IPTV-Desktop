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

// atob() yields one char per byte (Latin-1); EPG text is UTF-8, so multi-byte
// chars must be reassembled with TextDecoder or they render as mojibake
function decodeBase64Utf8(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export const getStreamElectronicProgramGuide = async (
  streamId: number,
): Promise<Array<ElectonicProgramGuide>> => {
  const { baseUrl, username, password } = getCredentials()
  const url = new URL(`${baseUrl}/player_api.php`)
  url.searchParams.set('username', username)
  url.searchParams.set('password', password)
  url.searchParams.set('action', 'get_simple_data_table')
  url.searchParams.set('stream_id', String(streamId))

  const response = await fetch(url.toString(), { method: 'GET' })
  if (!response.ok) throw new Error(`Unable to fetch EPG for stream ${streamId}`)

  const data = (await response.json()) as { epg_listings: Array<ElectonicProgramGuide> }

  return data.epg_listings.map((epg) => ({
    ...epg,
    title: epg.title ? decodeBase64Utf8(epg.title) : epg.title,
    description: epg.description ? decodeBase64Utf8(epg.description) : epg.description,
    start_date: new Date(epg.start_timestamp * 1000),
    end_date: new Date(epg.stop_timestamp * 1000),
  }))
}

export function getStreamUrl(streamId: number): string {
  const { baseUrl, username, password } = getCredentials()
  return `${baseUrl}/live/${username}/${password}/${streamId}.m3u8`
}

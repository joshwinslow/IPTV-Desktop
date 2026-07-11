// Legacy plaintext keys, kept only so any credentials saved before the move
// to safeStorage-backed IPC persistence can be migrated on first read.
const LS_SERVER_URL = 'iptv-desktop-server-url'
const LS_USERNAME = 'iptv-desktop-username'
const LS_PASSWORD = 'iptv-desktop-password'

export type XtreamCredentials = {
  baseUrl: string
  username: string
  password: string
}

export class NoCredentialsError extends Error {
  constructor() {
    super('No credentials configured. Please go to Settings.')
    this.name = 'NoCredentialsError'
  }
}

// Credentials live encrypted on disk (main process, via safeStorage) and are
// cached here in memory for the session after the first IPC round trip.
let cachedCredentials: XtreamCredentials | null | undefined = undefined

function migrateLegacyLocalStorageCredentials(): XtreamCredentials | null {
  const baseUrl = localStorage.getItem(LS_SERVER_URL)
  const username = localStorage.getItem(LS_USERNAME)
  const password = localStorage.getItem(LS_PASSWORD)
  if (!baseUrl || !username || !password) return null

  localStorage.removeItem(LS_SERVER_URL)
  localStorage.removeItem(LS_USERNAME)
  localStorage.removeItem(LS_PASSWORD)
  return { baseUrl, username, password }
}

export async function loadCredentials(): Promise<XtreamCredentials | null> {
  let creds = await window.api.getCredentials()
  if (!creds) {
    const legacy = migrateLegacyLocalStorageCredentials()
    if (legacy) {
      await window.api.saveCredentials(legacy)
      creds = legacy
    }
  }
  cachedCredentials = creds
  return creds
}

export async function saveCredentials(creds: XtreamCredentials): Promise<void> {
  const trimmed: XtreamCredentials = {
    baseUrl: creds.baseUrl.trim(),
    username: creds.username.trim(),
    password: creds.password.trim()
  }
  await window.api.saveCredentials(trimmed)
  cachedCredentials = trimmed
  categoriesCache = null
  streamsCache.clear()
}

export async function clearCredentials(): Promise<void> {
  await window.api.clearCredentials()
  cachedCredentials = null
  categoriesCache = null
  streamsCache.clear()
}

async function getCredentials(): Promise<XtreamCredentials> {
  if (cachedCredentials === undefined) {
    cachedCredentials = await loadCredentials()
  }
  if (!cachedCredentials) {
    throw new NoCredentialsError()
  }

  // Strip trailing slashes so `${baseUrl}/player_api.php` never produces `//`,
  // which the server 404s without CORS headers
  return { ...cachedCredentials, baseUrl: cachedCredentials.baseUrl.replace(/\/+$/, '') }
}

async function buildApiUrl(action: string, extra?: Record<string, string>): Promise<string> {
  const { baseUrl, username, password } = await getCredentials()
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

// Category lists barely change, but the loaders ask for them on every
// navigation (the detail route needs them just to resolve one name) and this
// panel is slow and caps concurrent requests — so serve from memory for a
// while. Invalidated whenever credentials change.
const CATEGORIES_TTL_MS = 5 * 60 * 1000
let categoriesCache: { fetchedAt: number; data: Category[] } | null = null

export const getAllCategories = async (): Promise<Array<Category>> => {
  if (categoriesCache && Date.now() - categoriesCache.fetchedAt < CATEGORIES_TTL_MS) {
    return categoriesCache.data
  }
  const url = await buildApiUrl('get_live_categories')
  const response = await fetch(url, { method: 'GET' })
  if (!response.ok) throw new Error('Unable to fetch all categories')
  const data = (await response.json()) as Array<Category>
  categoriesCache = { fetchedAt: Date.now(), data }
  return data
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

// Stream lists get the same in-memory TTL treatment as categories: the
// favorites route loader must re-run on every navigation (to pick up newly
// toggled favorites) and would otherwise re-hit the panel each time.
const STREAMS_TTL_MS = 5 * 60 * 1000
const streamsCache = new Map<string, { fetchedAt: number; data: Stream[] }>()

export const getStreamsByCategory = async (categoryId: string): Promise<Array<Stream>> => {
  const cached = streamsCache.get(categoryId)
  if (cached && Date.now() - cached.fetchedAt < STREAMS_TTL_MS) {
    return cached.data
  }
  const url = await buildApiUrl('get_live_streams', { category_id: categoryId })
  const response = await fetch(url, { method: 'GET' })
  if (!response.ok) throw new Error(`Unable to fetch streams for category ${categoryId}`)
  const data = (await response.json()) as Array<Stream>
  streamsCache.set(categoryId, { fetchedAt: Date.now(), data })
  return data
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
  has_archive: number
  start_date: Date
  end_date: Date
}

// How far ahead the guide displays. Also bounds the IPC payload: the main
// process holds several days of programmes per channel, but only this window
// is ever rendered, so only it crosses over. Guide.tsx caps its timeline
// width to the same constant.
export const EPG_WINDOW_HOURS = 24

// The whole guide comes from one xmltv.php download parsed and cached in the
// main process — per-stream player_api EPG calls 503 past ~12 concurrent
// requests on this panel. Keyed by epg_channel_id, not stream_id.
export const getBulkElectronicProgramGuide = async (
  channelIds: string[]
): Promise<Record<string, Array<ElectonicProgramGuide>>> => {
  const { baseUrl, username, password } = await getCredentials()

  // Window starts at the top of the current hour to match the guide timeline's
  // origin, so a program already underway still comes through.
  const nowDate = new Date()
  const windowStart = Math.floor(
    new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate(),
      nowDate.getHours(),
      0,
      0
    ).getTime() / 1000
  )
  const windowEnd = windowStart + EPG_WINDOW_HOURS * 3600

  const byChannel = await window.api.getEpgPrograms({
    baseUrl,
    username,
    password,
    channelIds,
    windowStart,
    windowEnd
  })

  // "Now playing" is deliberately not computed here: the query is cached with
  // staleTime: Infinity, so anything time-derived would freeze at fetch time.
  // The guide derives it from the timestamps against a ticking clock.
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
      has_archive: 0,
      start_date: new Date(p.start_timestamp * 1000),
      end_date: new Date(p.stop_timestamp * 1000)
    }))
  }
  return result
}

export async function getStreamUrl(streamId: number): Promise<string> {
  const { baseUrl, username, password } = await getCredentials()
  return `${baseUrl}/live/${username}/${password}/${streamId}.m3u8`
}

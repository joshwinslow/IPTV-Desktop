import {
  ensureSourcesLoaded,
  getActiveSourceOrThrow,
  registerSourceMutationHandler,
  type XtreamSource
} from '@renderer/lib/sources'

export { NoCredentialsError } from '@renderer/lib/sources'

async function getCredentials(): Promise<XtreamSource> {
  await ensureSourcesLoaded()
  const source = getActiveSourceOrThrow()

  // Strip trailing slashes so `${baseUrl}/player_api.php` never produces `//`,
  // which the server 404s without CORS headers
  return { ...source, baseUrl: source.baseUrl.replace(/\/+$/, '') }
}

function buildApiUrl(source: XtreamSource, action: string, extra?: Record<string, string>): string {
  const url = new URL(`${source.baseUrl}/player_api.php`)
  url.searchParams.set('username', source.username)
  url.searchParams.set('password', source.password)
  url.searchParams.set('action', action)
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      url.searchParams.set(k, v)
    }
  }
  return url.toString()
}

export type ConnectionTestErrorReason = 'unreachable' | 'auth' | 'invalid'

export class ConnectionTestError extends Error {
  reason: ConnectionTestErrorReason
  constructor(reason: ConnectionTestErrorReason, message: string) {
    super(message)
    this.name = 'ConnectionTestError'
    this.reason = reason
  }
}

const CONNECTION_TEST_TIMEOUT_MS = 10_000

// Validates candidate credentials with a single player_api auth call before a
// source is saved (first-run setup and the Settings add/edit dialog both use
// this). The panel 503s past ~12-25 concurrent requests, but one call here is
// well under that and catches a bad URL or bad credentials before they're
// ever stored.
export async function testSourceConnection(input: {
  baseUrl: string
  username: string
  password: string
}): Promise<void> {
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(`${baseUrl}/player_api.php`)
  } catch {
    throw new ConnectionTestError('invalid', "That URL doesn't look like an Xtream server")
  }
  url.searchParams.set('username', input.username.trim())
  url.searchParams.set('password', input.password.trim())

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), CONNECTION_TEST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(url.toString(), { method: 'GET', signal: controller.signal })
  } catch {
    throw new ConnectionTestError('unreachable', "Couldn't reach the server")
  } finally {
    clearTimeout(timeout)
  }

  if (!response.ok) {
    throw new ConnectionTestError('unreachable', "Couldn't reach the server")
  }

  let data: unknown
  try {
    data = await response.json()
  } catch {
    throw new ConnectionTestError('invalid', "That URL doesn't look like an Xtream server")
  }

  const auth = (data as { user_info?: { auth?: number } })?.user_info?.auth
  if (auth !== 1) {
    throw new ConnectionTestError('auth', 'Sign-in failed — check your username and password')
  }
}

export type Category = {
  category_id: string
  category_name: string
}

// Category lists barely change, but the loaders ask for them on every
// navigation (the detail route needs them just to resolve one name) and this
// panel is slow and caps concurrent requests — so serve from memory for a
// while. Keyed per source id and invalidated whenever that source's
// credentials change or it's deleted.
const CATEGORIES_TTL_MS = 5 * 60 * 1000
const categoriesCache = new Map<string, { fetchedAt: number; data: Category[] }>()

export const getAllCategories = async (): Promise<Array<Category>> => {
  const source = await getCredentials()
  const cached = categoriesCache.get(source.id)
  if (cached && Date.now() - cached.fetchedAt < CATEGORIES_TTL_MS) {
    return cached.data
  }
  const url = buildApiUrl(source, 'get_live_categories')
  const response = await fetch(url, { method: 'GET' })
  if (!response.ok) throw new Error('Unable to fetch all categories')
  const data = (await response.json()) as Array<Category>
  categoriesCache.set(source.id, { fetchedAt: Date.now(), data })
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
// toggled favorites) and would otherwise re-hit the panel each time. Keyed
// `sourceId:categoryId` so switching sources never serves stale streams.
const STREAMS_TTL_MS = 5 * 60 * 1000
const streamsCache = new Map<string, { fetchedAt: number; data: Stream[] }>()

export const getStreamsByCategory = async (categoryId: string): Promise<Array<Stream>> => {
  const source = await getCredentials()
  const cacheKey = `${source.id}:${categoryId}`
  const cached = streamsCache.get(cacheKey)
  if (cached && Date.now() - cached.fetchedAt < STREAMS_TTL_MS) {
    return cached.data
  }
  const url = buildApiUrl(source, 'get_live_streams', { category_id: categoryId })
  const response = await fetch(url, { method: 'GET' })
  if (!response.ok) throw new Error(`Unable to fetch streams for category ${categoryId}`)
  const data = (await response.json()) as Array<Stream>
  streamsCache.set(cacheKey, { fetchedAt: Date.now(), data })
  return data
}

// A source's credentials changed or it was deleted - its cached category/
// stream lists are dead weight (and, for a credentials change, stale).
registerSourceMutationHandler((sourceId) => {
  categoriesCache.delete(sourceId)
  for (const key of streamsCache.keys()) {
    if (key.startsWith(`${sourceId}:`)) streamsCache.delete(key)
  }
})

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

import { cachedFetch, getCredentials, SHORT_TTL_MS, xtreamList } from '@renderer/api/xtream-client'

// Live TV half of the Xtream API. VOD (movies + series) lives in
// vod-service.ts; both share the credentials/URL/cache plumbing in
// xtream-client.ts.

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

// Shared by live, VOD, and series category lists — the panel returns the same
// shape for all three actions.
export type Category = {
  category_id: string
  category_name: string
}

export const getAllCategories = async (): Promise<Array<Category>> =>
  cachedFetch('live-categories', SHORT_TTL_MS, (source) =>
    xtreamList<Category>(source, 'get_live_categories')
  )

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

export const getStreamsByCategory = async (categoryId: string): Promise<Array<Stream>> =>
  cachedFetch(`live-streams:${categoryId}`, SHORT_TTL_MS, (source) =>
    xtreamList<Stream>(source, 'get_live_streams', { category_id: categoryId })
  )

export type ElectonicProgramGuide = {
  id: string
  title: string
  description: string
  start_timestamp: number
  stop_timestamp: number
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
      title: p.title,
      description: p.description,
      start_timestamp: p.start_timestamp,
      stop_timestamp: p.stop_timestamp
    }))
  }
  return result
}

export async function getStreamUrl(streamId: number): Promise<string> {
  const { baseUrl, username, password } = await getCredentials()
  return `${baseUrl}/live/${username}/${password}/${streamId}.m3u8`
}

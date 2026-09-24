import { queryClient } from '@renderer/lib/queryClient'
import {
  ensureSourcesLoaded,
  getActiveSourceOrThrow,
  registerSourceMutationHandler,
  type XtreamSource
} from '@renderer/lib/sources'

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

// Category and stream lists barely change, but loaders ask for them on every
// navigation (the detail route needs categories just to resolve one name; the
// favorites/list loaders re-run each visit to pick up newly added channels)
// and this panel is slow and caps concurrent requests. So both go through the
// shared QueryClient: a 5-minute cache, and concurrent callers (a hover
// preload racing the click, two loaders wanting the same category) share one
// in-flight request. Keyed under ['source', id] so a source edit or delete
// drops everything it owns in one call (see the mutation handler below).
const LIST_STALE_TIME_MS = 5 * 60 * 1000

export const getAllCategories = async (): Promise<Array<Category>> => {
  const source = await getCredentials()
  return queryClient.fetchQuery({
    queryKey: ['source', source.id, 'categories'],
    staleTime: LIST_STALE_TIME_MS,
    queryFn: async () => {
      const response = await fetch(buildApiUrl(source, 'get_live_categories'))
      if (!response.ok) throw new Error('Unable to fetch all categories')
      return (await response.json()) as Array<Category>
    }
  })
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
  const source = await getCredentials()
  return queryClient.fetchQuery({
    queryKey: ['source', source.id, 'streams', categoryId],
    staleTime: LIST_STALE_TIME_MS,
    queryFn: async () => {
      const response = await fetch(
        buildApiUrl(source, 'get_live_streams', { category_id: categoryId })
      )
      if (!response.ok) throw new Error(`Unable to fetch streams for category ${categoryId}`)
      return (await response.json()) as Array<Stream>
    }
  })
}

// Resolves saved channel references (favorites, a channel list) back to live
// Stream objects, in the saved order. The panel has no fetch-by-id, so this
// pulls each referenced category's stream list — in batches, since it 503s
// past ~12 concurrent requests. A stream can be listed under more than one
// category, so results are deduped by stream_id; channels no longer on the
// panel drop out.
const CATEGORY_FETCH_BATCH = 8

export async function resolveSavedStreams(
  entries: ReadonlyArray<{ streamId: number; categoryId: string }>
): Promise<Stream[]> {
  if (entries.length === 0) return []

  const categoryIds = [...new Set(entries.map((e) => e.categoryId))]
  const byCategory: Stream[][] = []
  for (let i = 0; i < categoryIds.length; i += CATEGORY_FETCH_BATCH) {
    const batch = categoryIds.slice(i, i + CATEGORY_FETCH_BATCH)
    byCategory.push(...(await Promise.all(batch.map(getStreamsByCategory))))
  }

  const order = new Map(entries.map((e, i) => [e.streamId, i]))
  const seen = new Set<number>()
  return byCategory
    .flat()
    .filter((s) => {
      if (!order.has(s.stream_id) || seen.has(s.stream_id)) return false
      seen.add(s.stream_id)
      return true
    })
    .sort((a, b) => order.get(a.stream_id)! - order.get(b.stream_id)!)
}

// A source's credentials changed or it was deleted - its cached lists and
// guide are dead weight (and, for a credentials change, stale).
registerSourceMutationHandler((sourceId) => {
  queryClient.removeQueries({ queryKey: ['source', sourceId] })
  queryClient.removeQueries({ queryKey: ['epg', sourceId] })
})

export type ElectonicProgramGuide = {
  id: string
  title: string
  description: string
  start_timestamp: number
  stop_timestamp: number
}

// How far ahead the guide displays. Also bounds the IPC payload: the main
// process holds several days of programmes per channel, but only this window
// is ever rendered, so only it crosses over. useEpgTimeline caps the guide's
// timeline width to the same constant.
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

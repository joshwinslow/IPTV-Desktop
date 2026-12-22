// Pure helpers for the TMDB key, kept out of tmdbService.ts (which imports
// electron) so they're unit-tested directly.

const MAX_KEY_LENGTH = 1000

/**
 * TMDB accepts two credentials: the v3 "API Key" (32 hex characters, sent as
 * `api_key=`) and the v4 "API Read Access Token" (a JWT, sent as a bearer
 * token). Users find both on the same settings page, so take either.
 */
export function isReadAccessToken(key: string): boolean {
  return key.split('.').length === 3
}

export function authHeaders(key: string): Record<string, string> {
  return isReadAccessToken(key)
    ? { Authorization: `Bearer ${key}`, Accept: 'application/json' }
    : { Accept: 'application/json' }
}

/** Appends `api_key` for a v3 key; a v4 token travels in the header instead. */
export function withKey(url: string, key: string): string {
  if (isReadAccessToken(key)) return url
  return `${url}${url.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(key)}`
}

/** Validates a `tmdb:save-key` payload: trimmed, non-empty, no whitespace. */
export function validateTmdbKeyInput(input: unknown): string {
  if (typeof input !== 'string') throw new Error('Invalid TMDB key')
  const key = input.trim()
  if (!key || key.length > MAX_KEY_LENGTH || /\s/.test(key)) throw new Error('Invalid TMDB key')
  return key
}

/** 401 is TMDB's answer to a bad key; any other failure says nothing about
    the key (outage, rate limit), so it isn't treated as invalid. */
export function classifyAuthResponse(status: number): 'valid' | 'invalid' | 'unreachable' {
  if (status >= 200 && status < 300) return 'valid'
  if (status === 401) return 'invalid'
  return 'unreachable'
}

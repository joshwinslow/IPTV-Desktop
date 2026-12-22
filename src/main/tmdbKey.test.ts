import { describe, expect, it } from 'vitest'
import {
  authHeaders,
  classifyAuthResponse,
  isReadAccessToken,
  validateTmdbKeyInput,
  withKey
} from './tmdbKey'

const V3 = '0123456789abcdef0123456789abcdef'
const V4 = 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJ4In0.c2lnbmF0dXJl'

describe('TMDB key helpers', () => {
  it('tells a v4 read token from a v3 key', () => {
    expect(isReadAccessToken(V4)).toBe(true)
    expect(isReadAccessToken(V3)).toBe(false)
  })

  it('sends a v3 key as api_key and a v4 token as a bearer header', () => {
    expect(withKey('https://x/3/a', V3)).toBe(`https://x/3/a?api_key=${V3}`)
    expect(withKey('https://x/3/a?page=2', V3)).toBe(`https://x/3/a?page=2&api_key=${V3}`)
    expect(withKey('https://x/3/a', V4)).toBe('https://x/3/a')
    expect(authHeaders(V4).Authorization).toBe(`Bearer ${V4}`)
    expect(authHeaders(V3).Authorization).toBeUndefined()
  })

  it('validates save payloads', () => {
    expect(validateTmdbKeyInput(`  ${V3}\n`)).toBe(V3)
    expect(() => validateTmdbKeyInput('')).toThrow()
    expect(() => validateTmdbKeyInput('has space')).toThrow()
    expect(() => validateTmdbKeyInput(42)).toThrow()
    expect(() => validateTmdbKeyInput('x'.repeat(1001))).toThrow()
  })

  it('treats only 401 as an invalid key', () => {
    expect(classifyAuthResponse(200)).toBe('valid')
    expect(classifyAuthResponse(401)).toBe('invalid')
    expect(classifyAuthResponse(429)).toBe('unreachable')
    expect(classifyAuthResponse(503)).toBe('unreachable')
  })
})

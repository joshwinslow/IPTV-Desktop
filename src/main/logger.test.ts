import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, ipcMain: {}, shell: {} }))

const { redact } = await import('./logger')

describe('redact', () => {
  it('masks credentials in stream paths', () => {
    expect(redact('GET http://p:80/live/bob/s3cret/123.ts failed')).toBe(
      'GET http://p:80/live/***/***/123.ts failed'
    )
    expect(redact('/movie/bob/pw/9.mkv and /series/bob/pw/e1.mp4')).toBe(
      '/movie/***/***/9.mkv and /series/***/***/e1.mp4'
    )
  })

  it('masks username= and password= query values', () => {
    expect(redact('player_api.php?username=bob&password=s3cret&action=x')).toBe(
      'player_api.php?username=***&password=***&action=x'
    )
    expect(redact("src='xmltv.php?Password=abc'")).toBe("src='xmltv.php?Password=***'")
  })

  it('masks TMDB keys and bearer tokens', () => {
    expect(redact('GET /3/discover/movie?api_key=abc123&page=2')).toBe(
      'GET /3/discover/movie?api_key=***&page=2'
    )
    expect(redact('Authorization: Bearer eyJh.eyJz.sig-1')).toBe('Authorization: Bearer ***')
  })

  it('leaves unrelated text alone', () => {
    expect(redact('Renderer process gone: crashed')).toBe('Renderer process gone: crashed')
  })
})

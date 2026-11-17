import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: {} }))

const { isAppUrl } = await import('./ipcGuard')

describe('isAppUrl', () => {
  const prod = { fileUrl: 'file:///Applications/IPTV%20Desktop.app/out/renderer/index.html' }
  const dev = { devOrigin: 'http://localhost:5173' }

  it('accepts the bundled page with any hash route', () => {
    expect(isAppUrl(prod.fileUrl, prod)).toBe(true)
    expect(isAppUrl(`${prod.fileUrl}#/movies/3?open=9`, prod)).toBe(true)
  })

  it('rejects other files and remote pages in production', () => {
    expect(isAppUrl('file:///etc/passwd', prod)).toBe(false)
    expect(isAppUrl('https://evil.example/', prod)).toBe(false)
    expect(isAppUrl('http://localhost:5173/', prod)).toBe(false)
  })

  it('accepts only the dev server origin in dev', () => {
    expect(isAppUrl('http://localhost:5173/#/categories', dev)).toBe(true)
    expect(isAppUrl('http://localhost:5174/', dev)).toBe(false)
    expect(isAppUrl('https://evil.example/', dev)).toBe(false)
  })

  it('rejects missing, garbage, and unconfigured', () => {
    expect(isAppUrl(undefined, prod)).toBe(false)
    expect(isAppUrl('not a url', prod)).toBe(false)
    expect(isAppUrl(prod.fileUrl, null)).toBe(false)
  })
})

import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, safeStorage: {}, ipcMain: {}, shell: {} }))

const { validateSources } = await import('./credentialsStore')

const source = {
  id: 'a',
  name: 'Home',
  baseUrl: 'http://panel.example:8080',
  username: 'u',
  password: 'p/#?% x'
}

describe('validateSources', () => {
  it('accepts valid sources and strips extra fields', () => {
    expect(validateSources([{ ...source, extra: 1 }])).toEqual([source])
    expect(validateSources([])).toEqual([])
  })

  it('rejects non-arrays and oversized lists', () => {
    expect(() => validateSources({})).toThrow()
    expect(() => validateSources(Array(51).fill(source))).toThrow()
  })

  it('rejects missing, non-string and oversized fields', () => {
    expect(() => validateSources([{ ...source, password: undefined }])).toThrow()
    expect(() => validateSources([{ ...source, name: 3 }])).toThrow()
    expect(() => validateSources([{ ...source, username: 'x'.repeat(2001) }])).toThrow()
    expect(() => validateSources([null])).toThrow()
  })

  it('rejects non-http(s) base URLs', () => {
    expect(() => validateSources([{ ...source, baseUrl: 'file:///etc' }])).toThrow()
    expect(() => validateSources([{ ...source, baseUrl: 'javascript:alert(1)' }])).toThrow()
    expect(() => validateSources([{ ...source, baseUrl: 'panel.example' }])).toThrow()
    expect(validateSources([{ ...source, baseUrl: 'https://x' }])).toHaveLength(1)
  })
})

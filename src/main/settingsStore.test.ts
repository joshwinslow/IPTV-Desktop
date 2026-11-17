import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, ipcMain: {} }))

const { sanitize } = await import('./settingsStore')

describe('settingsStore.sanitize', () => {
  it('keeps valid keys', () => {
    expect(
      sanitize({ theme: 'dark', volume: 0.5, windowWidth: 800, liveBufferSeconds: 10 })
    ).toEqual({
      theme: 'dark',
      volume: 0.5,
      windowWidth: 800,
      liveBufferSeconds: 10
    })
  })

  it('drops unknown keys and invalid values', () => {
    expect(
      sanitize({ theme: 'neon', volume: 2, windowHeight: -1, liveBufferSeconds: NaN, evil: true })
    ).toEqual({})
  })

  it('returns {} for non-objects', () => {
    expect(sanitize(null)).toEqual({})
    expect(sanitize('x')).toEqual({})
  })
})

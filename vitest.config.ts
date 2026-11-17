import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

// Unit tests cover pure logic only (parsing, normalization, sorting, ffmpeg
// argument building) — no Electron, no DOM. Aliases mirror the renderer's in
// electron.vite.config.ts.
export default defineConfig({
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer/src'),
      '@': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
})

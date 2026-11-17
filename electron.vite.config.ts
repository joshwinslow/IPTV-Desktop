import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'

export default defineConfig({
  // Externalize so ffmpeg-static resolves its binary path from node_modules
  // instead of being inlined with a broken __dirname
  main: { plugins: [externalizeDepsPlugin()] },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    // electron-vite leaves the renderer unminified by default; minifying
    // took its JS from 2.6 MB to 1.1 MB (Nov 2026), i.e. less to parse at launch.
    build: { minify: 'esbuild' },
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [
      tailwindcss(),
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
        routesDirectory: resolve('src/renderer/src/routes'),
        generatedRouteTree: `${resolve('src/renderer/src')}/routeTree.gen.ts`
      }),
      react()
    ]
  }
})

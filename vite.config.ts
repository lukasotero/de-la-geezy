import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { version } from './package.json'

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        // Rollup already discards these misplaced comments in Zod's published JS.
        if (warning.code === 'INVALID_ANNOTATION' && /[/\\]node_modules[/\\]zod[/\\]v4[/\\]core[/\\]/.test(warning.id ?? '')) return
        warn(warning)
      },
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(id)) return 'react'
          if (/\/node_modules\/(?:radix-ui|@radix-ui\/[^/]+)\//.test(id)) return 'radix'
          if (id.includes('/node_modules/zod/')) return 'validation'
          if (id.includes('/node_modules/dexie/')) return 'storage'
          if (/\/node_modules\/(?:motion|framer-motion|motion-dom|motion-utils)\//.test(id)) return 'motion'
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})

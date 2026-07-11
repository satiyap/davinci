import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  base: './',
  resolve: {
    alias: {
      // Single shared engine, imported the same way by the web app and the CLI.
      '@davinci/engine': fileURLToPath(new URL('../engine/index.ts', import.meta.url)),
    },
  },
  // Allow importing the engine, which lives one level above the web/ root.
  server: { fs: { allow: ['..'] } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          codemirror: [
            '@codemirror/autocomplete',
            '@codemirror/commands',
            '@codemirror/language',
            '@codemirror/search',
            '@codemirror/state',
            '@codemirror/view',
            '@lezer/highlight',
          ],
          vue: ['vue'],
        },
      },
    },
  },
})

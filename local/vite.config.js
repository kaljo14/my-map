import { resolve } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// Only the Compose dev server uses this entry. Keep host .env files out of it.
export default defineConfig({
  envDir: false,
  optimizeDeps: { entries: ['local/stack.js'] },
  plugins: [
    vue(),
    {
      name: 'compose-map',
      transformIndexHtml(html) {
        return html.replace('/src/main.ts', '/local/stack.js')
      },
    },
  ],
  resolve: {
    alias: { '@': resolve('src'), '@clerk/vue': resolve('local/guest.js') },
  },
  define: {
    'import.meta.env.VITE_LOCAL_GUEST': 'true',
    'import.meta.env.VITE_CADASTRE_ENABLED': JSON.stringify(process.env.VITE_CADASTRE_ENABLED ?? '0'),
  },
  server: {
    host: '0.0.0.0',
    port: 8888,
    strictPort: true,
    proxy: {
      '/api/martin': {
        target: process.env.MARTIN_API_URL || 'http://martin:3000',
        rewrite: path => path.replace(/^\/api\/martin/, ''),
      },
      '/api': process.env.PLACES_API_URL || 'http://api:8080',
    },
  },
})

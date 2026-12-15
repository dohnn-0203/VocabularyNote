import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { localLogin } from './tools/local-login.mjs'
import { localMembers } from './server/local.mjs'
import { ocrAssets } from './tools/ocr-assets.mjs'

export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true, cors: false,
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin' },
  },
  plugins: [react(), ocrAssets(), {
    name: 'vocanote-local-login',
    apply: 'serve',
    configureServer(server) {
      const members = localMembers(server.config.root)
      server.httpServer?.once('close', members.close)
      server.middlewares.use(members.middleware)
      server.middlewares.use(localLogin(server.config.root))
    },
  }],
})

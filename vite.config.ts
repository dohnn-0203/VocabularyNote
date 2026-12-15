import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { localLogin } from './tools/local-login.mjs'

export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true, cors: false,
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' },
  },
  plugins: [react(), {
    name: 'vocanote-local-login',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(localLogin(server.config.root))
    },
  }],
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // WHY proxy?
    // React runs on port 3000, backend on port 4000.
    // Browser blocks cross-origin requests (CORS).
    // Vite proxy forwards /api/* and /ws to backend — same origin to browser.
    // In production, Nginx does this job.
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/ws': {
        target: 'ws://localhost:4000',
        ws: true,
      }
    }
  }
})

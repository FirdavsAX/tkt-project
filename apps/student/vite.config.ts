import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // The API runs on wrangler's default port in development.
    proxy: { '/v1': 'http://localhost:8787' },
  },
})

import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// The FastAPI backend. In dev the frontend calls the same origin under /api and
// Vite proxies it here, which avoids CORS and localhost IPv4/IPv6 mismatches.
const backend = process.env.VITE_API_PROXY || 'http://127.0.0.1:8000'
const proxy = {
  '/api': {
    target: backend,
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // A stray node_modules tree lives at the repo root, so `react` can resolve to two
  // different copies (the app's and the root's). Two React instances means every hook
  // in a dependency like framer-motion throws "Invalid hook call". Pin one copy.
  resolve: { dedupe: ['react', 'react-dom'] },
  build: {
    rollupOptions: {
      output: {
        // Split rarely-changing vendor libraries into separate cached chunks.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('@supabase/')) return 'vendor-supabase'
          if (id.includes('framer-motion')) return 'vendor-motion'
          if (
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('/react-dom/') ||
            id.includes('\\react-dom\\') ||
            id.includes('/react-router') ||
            id.includes('\\react-router') ||
            id.includes('/scheduler/') ||
            id.includes('\\scheduler\\')
          ) {
            return 'vendor-react'
          }
          return undefined
        },
      },
    },
  },
  server: { proxy },
  preview: { proxy },
})

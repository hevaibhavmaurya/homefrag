import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  worker: { format: 'es' },
  plugins: [tailwindcss()],
  server: {
    proxy: {
      '/xr': { target: 'http://localhost:3000' },
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
})

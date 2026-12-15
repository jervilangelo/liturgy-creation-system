import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves the app from /liturgy-creation-system/.
// Override with VITE_BASE (e.g. "/" on Vercel) when hosting elsewhere.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/liturgy-creation-system/',
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'node',
  },
})

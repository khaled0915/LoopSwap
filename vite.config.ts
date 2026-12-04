import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      manifest: false,
      injectRegister: 'script',
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,css,html,json,png,woff2}'] },
    }),
  ],
})

import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { createExchangeHandler } from './api/skill-exchange'

function localExchange(mode: string): Plugin {
  const env = loadEnv(mode,process.cwd(),'')
  const handler = createExchangeHandler(() => env)
  const mount = (server: Pick<ViteDevServer,'middlewares'>) => {
    server.middlewares.use((req,res,next) => {
      if (req.url?.split('?')[0] === '/api/skill-exchange') void handler(req,res)
      else next()
    })
  }
  return { name: 'loopswap-local-exchange', apply: 'serve', configureServer: mount, configurePreviewServer: mount }
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    localExchange(mode),
    VitePWA({
      manifest: false,
      injectRegister: 'script',
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,json,png,woff2}'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
}))

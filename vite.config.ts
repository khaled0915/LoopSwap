import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { createExchangeHandler } from './api/skill-exchange'
import { createQuickHelpHandler } from './api/quick-help'
import { createCommunityHandler } from './api/community'
import { createLeaderboardHandler } from './api/leaderboard'
import { createProjectsHandler } from './api/projects'
import { createAssistantHandler } from './api/assistant'

function localExchange(mode: string): Plugin {
  const env = loadEnv(mode,process.cwd(),'')
  const exchange = createExchangeHandler(() => env)
  const quickHelp = createQuickHelpHandler(() => env)
  const community = createCommunityHandler(() => env)
  const leaderboard = createLeaderboardHandler(() => env)
  const projects = createProjectsHandler(() => env)
  const assistant = createAssistantHandler(() => env)
  const mount = (server: Pick<ViteDevServer,'middlewares'>) => {
    server.middlewares.use((req,res,next) => {
      const path = req.url?.split('?')[0]
      if (path === '/api/skill-exchange') void exchange(req,res)
      else if (path === '/api/quick-help') void quickHelp(req,res)
      else if (path === '/api/community') void community(req,res)
      else if (path === '/api/leaderboard') void leaderboard(req,res)
      else if (path === '/api/projects') void projects(req,res)
      else if (path === '/api/assistant') void assistant(req,res)
      else next()
    })
  }
  return { name: 'loopswap-local-exchange', apply: 'serve', configureServer: mount, configurePreviewServer: mount }
}

export default defineConfig(({ mode }) => ({
  build: { rollupOptions: { output: { manualChunks: { supabase: ['@supabase/supabase-js'] } } } },
  plugins: [
    react(),
    tailwindcss(),
    localExchange(mode),
    VitePWA({
      manifest: false,
      injectRegister: 'script',
      registerType: 'autoUpdate',
      workbox: {
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,json,png,woff2}'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
}))

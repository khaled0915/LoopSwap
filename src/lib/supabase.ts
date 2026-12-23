import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

// Accounts only. The guest demo stays in the browser and never uses this client.
function configuredClient() {
  if (!url || !key) return null
  try {
    return createClient(url,key,{
      auth: { storageKey: 'loopswap.account.auth.' + new URL(url).host, flowType: 'pkce' },
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    return null
  }
}

export const accountClient = configuredClient()

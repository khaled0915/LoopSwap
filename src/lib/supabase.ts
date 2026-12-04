import { createClient } from '@supabase/supabase-js'
import { seed, uuid, type ExchangeState } from './skillExchange'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

function configuredClient() {
  if (!url || !key) return null
  try {
    return createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'loopswap.guest.auth' },
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    return null
  }
}

const supabase = configuredClient()
export const isSupabaseConfigured = supabase !== null
export const accountClient = url && key && supabase ? createClient(url,key, {
  auth: { storageKey: 'loopswap.account.auth.' + new URL(url).host, flowType: 'pkce' },
}) : null

export interface Snapshot { revision: number; market: ExchangeState }
export type Source = 'Supabase' | 'Local demo'
const localKey = 'loopswap.market.v1'

export class SupabaseQueryError extends Error {
  constructor(message: string, readonly code?: string) { super(message) }
}
export class ConnectionError extends SupabaseQueryError {}

async function rpc(name: string, args: Record<string, unknown>) {
  if (!supabase || !navigator.onLine) throw new ConnectionError('Supabase is unreachable.')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const { data, error, status } = await supabase.rpc(name, args).abortSignal(controller.signal)
    if (error) {
      console.error(error.message)
      if (status === 0 || status === 408 || status >= 500) throw new ConnectionError(error.message)
      throw new SupabaseQueryError(error.message, error.code)
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}

function demoId() {
  const saved = localStorage.getItem('loopswap.demo.id')
  if (saved) return saved
  const id = uuid()
  localStorage.setItem('loopswap.demo.id', id)
  return id
}

export async function save(source: Source, snapshot: Snapshot, market: ExchangeState, reset = false): Promise<Snapshot> {
  let revision = snapshot.revision + 1
  if (source === 'Supabase') {
    const data = await rpc('loopswap_save', {
      p_demo: demoId(), p_revision: snapshot.revision, p_market: reset ? { ...market, reset: true } : market,
    })
    revision = Number(data)
  } else {
    const previous = localStorage.getItem(localKey)
    if (previous && JSON.parse(previous).revision !== snapshot.revision) throw Error('Demo changed. Please retry.')
    localStorage.setItem(localKey, JSON.stringify({ revision, market }))
  }
  return { revision, market }
}

export async function load(source: Source, fallbackExchange?: ExchangeState): Promise<Snapshot> {
  if (source === 'Supabase') {
    const data = await rpc('loopswap_read', { p_demo: demoId() })
    if (data) return data as Snapshot
  } else {
    const previous = localStorage.getItem(localKey)
    if (previous) return JSON.parse(previous) as Snapshot
  }
  const market = fallbackExchange ?? seed()
  try {
    return await save(source, { revision: 0, market }, market)
  } catch (e) {
    // Another tab may have initialized the same demo while the first read was in flight.
    if (source === 'Supabase' && e instanceof SupabaseQueryError && e.code === '40001') {
      const data = await rpc('loopswap_read', { p_demo: demoId() })
      if (data) return data as Snapshot
    }
    throw e
  }
}

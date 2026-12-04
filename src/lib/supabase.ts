import { createClient } from '@supabase/supabase-js'
import { seed, uuid, type Market } from './market'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}) : null

export interface Snapshot { revision: number; market: Market }
export type Source = 'Supabase' | 'Local demo'
const localKey = 'loopswap.market.v1'

export class ConnectionError extends Error {}

async function rpc(name: string, args: Record<string, unknown>) {
  if (!supabase || !navigator.onLine) throw new ConnectionError('Supabase is unreachable.')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const { data, error, status } = await supabase.rpc(name, args).abortSignal(controller.signal)
    if (error && (status === 0 || status === 408 || status >= 500)) throw new ConnectionError('Supabase is unreachable.')
    if (error) throw Error(error.message)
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

export async function save(source: Source, snapshot: Snapshot, market: Market): Promise<Snapshot> {
  let revision = snapshot.revision + 1
  if (source === 'Supabase' && supabase) {
    const data = await rpc('loopswap_save', {
      p_demo: demoId(), p_revision: snapshot.revision, p_market: market,
    })
    revision = Number(data)
  } else {
    const previous = localStorage.getItem(localKey)
    if (previous && JSON.parse(previous).revision !== snapshot.revision) throw Error('Demo changed. Please retry.')
    localStorage.setItem(localKey, JSON.stringify({ revision, market }))
  }
  return { revision, market }
}

export async function load(source: Source, fallbackMarket?: Market): Promise<Snapshot> {
  if (source === 'Supabase' && supabase) {
    const data = await rpc('loopswap_read', { p_demo: demoId() })
    if (data) return data as Snapshot
  } else {
    const previous = localStorage.getItem(localKey)
    if (previous) return JSON.parse(previous) as Snapshot
  }
  const market = fallbackMarket ?? seed()
  try {
    return await save(source, { revision: 0, market }, market)
  } catch (e) {
    // Another tab may have initialized the same demo while the first read was in flight.
    if (source === 'Supabase' && !(e instanceof ConnectionError)) {
      const data = await rpc('loopswap_read', { p_demo: demoId() })
      if (data) return data as Snapshot
    }
    throw e
  }
}

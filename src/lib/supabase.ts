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
      if (error.code !== '40001' && (status === 0 || status === 408 || status >= 500)) {
        throw new ConnectionError(error.message,error.code)
      }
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

async function saveRemote(id: string, revision: number, market: ExchangeState, reset = false): Promise<Snapshot> {
  const data = await rpc('loopswap_save', {
    p_demo: id, p_revision: revision, p_market: reset ? { ...market, reset: true } : market,
  })
  return { revision: Number(data), market }
}

export async function save(source: Source, snapshot: Snapshot, market: ExchangeState, reset = false): Promise<Snapshot> {
  if (source === 'Supabase') return saveRemote(demoId(),snapshot.revision,market,reset)
  const previous = localStorage.getItem(localKey)
  if (previous && JSON.parse(previous).revision !== snapshot.revision) throw Error('Demo changed. Please retry.')
  const next = { revision: snapshot.revision + 1, market }
  localStorage.setItem(localKey,JSON.stringify(next))
  return next
}

async function readOrSeedRemote(id: string, fallbackExchange?: ExchangeState): Promise<Snapshot> {
  const read = async () => await rpc('loopswap_read', { p_demo: id }) as Snapshot | null
  const data = await read()
  if (data) return data
  try {
    return await saveRemote(id,0,fallbackExchange ?? seed())
  } catch (e) {
    if (e instanceof SupabaseQueryError && e.code === '40001') {
      const created = await read()
      if (created) return created
    }
    throw e
  }
}

const remoteReads = new Map<string,Promise<Snapshot>>()

export async function load(source: Source, fallbackExchange?: ExchangeState): Promise<Snapshot> {
  if (source === 'Local demo') {
    const previous = localStorage.getItem(localKey)
    if (previous) return JSON.parse(previous) as Snapshot
    const market = fallbackExchange ?? seed()
    return save(source,{ revision: 0, market },market)
  }
  const id = demoId()
  const inFlight = remoteReads.get(id)
  if (inFlight) return inFlight
  const read = () => readOrSeedRemote(id,fallbackExchange)
  const pending = navigator.locks ? navigator.locks.request('loopswap.demo.' + id,read) : read()
  remoteReads.set(id,pending)
  try { return await pending }
  finally { remoteReads.delete(id) }
}

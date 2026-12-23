import type { IncomingMessage, ServerResponse } from 'node:http'
import { createClient } from '@supabase/supabase-js'
import { Pool, type PoolClient } from 'pg'
import { ExchangeRuleError } from '../src/lib/skillExchange.js'
import { ApiError, id, object } from './exchangeInput.js'
import { exchangeDatabaseConfig } from './supabaseTls.js'

type Request = IncomingMessage & { body?: unknown }
const maxBodyBytes = 8192
export type ApiEnv = Partial<Record<'LOOPSWAP_DATABASE_URL' | 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY' | 'GEMINI_API_KEY' | 'KIMI_API_KEY' | 'KIMI_BASE_URL' | 'KIMI_MODEL',string>>
type Operations = {
  name: string
  connectionError: string
  read: (db: PoolClient, userId: string, request: Request) => Promise<unknown>
  write: (db: PoolClient, userId: string, requestId: string, command: unknown) => Promise<void>
}

async function bodyOf(request: Request) {
  let raw = request.body
  if (raw === undefined) {
    let total = 0
    const chunks: Buffer[] = []
    for await (const chunk of request) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      total += bytes.length
      if (total > maxBodyBytes) throw new ApiError(413,'Request is too large.')
      chunks.push(bytes)
    }
    raw = Buffer.concat(chunks).toString('utf8')
  }
  if (typeof raw !== 'string') {
    if (Buffer.byteLength(JSON.stringify(raw)) > maxBodyBytes) throw new ApiError(413,'Request is too large.')
    return object(raw)
  }
  if (Buffer.byteLength(raw) > maxBodyBytes) throw new ApiError(413,'Request is too large.')
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw new ApiError(400,'Invalid JSON.') }
  return object(parsed)
}

export function createAuthenticatedHandler(env: () => ApiEnv, operations: Operations) {
  let pool: Pool | undefined
  let authClient: ReturnType<typeof createClient> | undefined

  function connection() {
    const url = env().LOOPSWAP_DATABASE_URL
    if (!url) throw new ApiError(503, operations.connectionError)
    pool ??= new Pool({ ...exchangeDatabaseConfig(url), max: 2, connectionTimeoutMillis: 5000 })
    return pool
  }

  // One rule for every service and workspace: signed in, with a confirmed email address.
  async function confirmedUser(request: Request) {
    const token = request.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1]
    if (!token) throw new ApiError(401,`Sign in to use ${operations.name}.`)
    const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = env()
    if (!url || !key) throw new ApiError(503,'Sign-in is unavailable.')
    authClient ??= createClient(url,key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input,init) => fetch(input,{ ...init, signal: AbortSignal.timeout(5000) }) },
    })
    const { data, error } = await authClient.auth.getUser(token)
    if (error && (!error.status || error.status >= 500)) throw new ApiError(503,'Could not reach the sign-in service.')
    if (error || !data.user) throw new ApiError(401,'Your session expired. Sign in again.')
    if (!data.user.email_confirmed_at) throw new ApiError(403,'Confirm your email address to use LoopSwap.')
    return data.user
  }

  return async function handler(request: Request, response: ServerResponse) {
    response.setHeader('Cache-Control','private, no-store')
    response.setHeader('Content-Type','application/json; charset=utf-8')
    response.setHeader('Vary','Authorization')
    try {
      if (request.method !== 'GET' && request.method !== 'POST') {
        response.setHeader('Allow','GET, POST')
        throw new ApiError(405,'Unsupported method.')
      }
      const actor = await confirmedUser(request)
      const write = request.method === 'POST' ? await bodyOf(request) : undefined
      const db = await connection().connect()
      try {
        await db.query(write ? 'begin' : 'begin isolation level repeatable read read only')
        await db.query("set local statement_timeout = '5s'")
        if (write) await operations.write(db,actor.id,id(write.requestId),write.command)
        const snapshot = await operations.read(db,actor.id,request)
        await db.query('commit')
        response.end(JSON.stringify(snapshot))
      } catch (error) {
        await db.query('rollback').catch(() => {})
        throw error
      } finally {
        db.release()
      }
    } catch (error) {
      if (error instanceof ApiError || error instanceof ExchangeRuleError) {
        response.statusCode = error instanceof ApiError ? error.status : 409
        response.end(JSON.stringify({ error: error.message }))
      } else {
        console.error(`${operations.name} request failed`, error instanceof Error ? error.name : 'UnknownError',
          typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined,
          error instanceof Error ? error.message : '')
        response.statusCode = 503
        const name = operations.name.charAt(0).toUpperCase() + operations.name.slice(1)
        response.end(JSON.stringify({ error: `${name} is unavailable. Please try again.` }))
      }
    }
  }
}

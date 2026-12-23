import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLeaderboardHandler } from '../api/leaderboard'
import { uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('contribution leaderboard with PostgreSQL', () => {
  const ids = Array.from({ length: 3 }, uuid)
  const [campusA, campusB, outsider] = ids
  const env = () => ({ LOOPSWAP_DATABASE_URL: runtimeUrl, VITE_SUPABASE_URL: 'http://leaderboard-auth.test',
    VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder' })
  const leaderboard = createLeaderboardHandler(env)
  const server = createServer((req, res) => {
    void leaderboard(req as IncomingMessage & { body?: unknown }, res as ServerResponse)
  })
  let db: Pool
  let origin: string
  const realFetch = globalThis.fetch

  beforeAll(async () => {
    for (const value of [adminUrl!, runtimeUrl!]) {
      const url = new URL(value)
      if (url.hostname !== '127.0.0.1' || url.pathname !== '/loopswap_integration_test') {
        throw new Error('Use a disposable local loopswap_integration_test database.')
      }
    }
    db = new Pool({ connectionString: adminUrl })
    vi.stubEnv('LOOPSWAP_DATABASE_URL', runtimeUrl)
    vi.stubEnv('VITE_SUPABASE_URL', 'http://leaderboard-auth.test')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'integration-test-placeholder')
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      const url = new URL(args[0] instanceof Request ? args[0].url : String(args[0]))
      if (url.hostname !== 'leaderboard-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ', '')
      if (url.pathname !== '/auth/v1/user' || !token || !ids.includes(token)) {
        return Response.json({ message: 'Invalid session' }, { status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {} })
    })
    for (const [index, id] of ids.entries()) {
      await db.query('insert into auth.users(id,email) values ($1,$2) on conflict (id) do nothing', [id, id + '@campus.example'])
      await db.query(`insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,'campus',$2)
        on conflict (user_id) do nothing`, [id, 'Student ' + index])
    }
    await db.query(await readFile('supabase/contribution_events.sql', 'utf8'))
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not open.')
    origin = 'http://127.0.0.1:' + address.port
  })

  afterAll(async () => {
    if (server.listening) {
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
    await db?.end()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  async function send(path: string, user?: string, command?: object, requestId = uuid()) {
    return realFetch(origin + path, {
      method: command ? 'POST' : 'GET',
      headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
      body: command && JSON.stringify({ requestId, command }),
    })
  }

  it('rejects anonymous reads and any attempt to award points from the client', async () => {
    expect((await send('/api/leaderboard')).status).toBe(401)
    expect((await send('/api/leaderboard', campusA, { type: 'award' })).status).toBe(405)
  })

  it('keeps workspaces, time windows, ties, and hidden names separate', async () => {
    await db.query(`insert into loopswap.contribution_events(workspace_id,user_id,activity_type,source_id,points,label)
      values ('campus',$1,'skill_exchange',$2,10,'Recent ring'), ('campus',$3,'skill_exchange',$2,10,'Recent ring')`,
    [campusA, uuid(), campusB])
    await db.query(`insert into loopswap.contribution_events(workspace_id,user_id,activity_type,source_id,points,label,created_at)
      values ('campus',$1,'skill_exchange',$2,10,'Old ring', now() - interval '40 days')`, [outsider, uuid()])
    const showcaseOnly = uuid()
    await db.query('insert into auth.users(id,email) values ($1,$2)', [showcaseOnly, showcaseOnly + '@loopswap.example'])
    await db.query(`insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,'showcase','Showcase Only')`, [showcaseOnly])
    await db.query(`insert into loopswap.contribution_events(workspace_id,user_id,activity_type,source_id,points,label)
      values ('showcase',$1,'quick_help',$2,10,'Showcase help')`, [showcaseOnly, uuid()])
    const board = await (await send('/api/leaderboard?category=overall&period=all', campusA)).json()
    expect(board.leaders.some((row: { name: string }) => row.name === 'Showcase Only')).toBe(false)
    const tied = board.leaders.filter((row: { name: string }) => row.name === 'Student 0' || row.name === 'Student 1')
    expect(tied).toHaveLength(2)
    expect(tied[0].rank).toBe(tied[1].rank)
    expect(tied[0].points).toBe(tied[1].points)
    const week = await (await send('/api/leaderboard?period=week', campusA)).json()
    expect(week.leaders.some((row: { name: string }) => row.name === 'Student 2')).toBe(false)
    await db.query(`insert into loopswap.student_profile_details(workspace_id,user_id,details) values ('campus',$1,'{"showOnLeaderboard":false}')
      on conflict (workspace_id,user_id) do update set details=excluded.details`, [campusA])
    const hidden = await (await send('/api/leaderboard?period=all', campusA)).json()
    expect(hidden.leaders.some((row: { name: string }) => row.name === 'Student 0')).toBe(false)
    expect(hidden.me).toMatchObject({ hidden: true, rank: null })
    expect(hidden.me.points).toBeGreaterThan(0)
    expect(hidden.me.history.length).toBeGreaterThan(0)
    expect(JSON.stringify(hidden)).not.toContain(campusA)
  })
})

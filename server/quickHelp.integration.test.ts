import { createServer } from 'node:http'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createQuickHelpHandler } from '../api/quick-help'
import type { QuickHelpSnapshot } from '../src/lib/quickHelpContract'
import { uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('Quick Help API with PostgreSQL', () => {
  const [requester, firstHelper, secondHelper, otherStudent, showcase, noProfile] = Array.from({ length: 6 }, uuid)
  const profiles = [requester, firstHelper, secondHelper, otherStudent, showcase]
  const realFetch = globalThis.fetch
  const server = createServer(createQuickHelpHandler(() => ({
    LOOPSWAP_DATABASE_URL: runtimeUrl,
    VITE_SUPABASE_URL: 'http://quick-help-auth.test',
    VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder',
  })))
  let db: Pool | undefined
  let origin: string

  beforeAll(async () => {
    for (const value of [adminUrl!,runtimeUrl!]) {
      const url = new URL(value)
      if (url.hostname !== '127.0.0.1' || url.pathname !== '/loopswap_integration_test') {
        throw new Error('Use a disposable local loopswap_integration_test database.')
      }
    }
    db = new Pool({ connectionString: adminUrl })
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      const url = new URL(args[0] instanceof Request ? args[0].url : String(args[0]))
      if (url.hostname !== 'quick-help-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','')
      if (url.pathname !== '/auth/v1/user' || !token || ![...profiles,noProfile].includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', user_metadata: {} })
    })
    for (const [index, userId] of profiles.entries()) {
      await db.query('insert into auth.users(id,email) values ($1,$2)', [userId,userId + '@campus.example'])
      await db.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3)',
        [userId,userId === showcase ? 'showcase' : 'campus','Quick Help tester ' + index])
    }
    await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not open.')
    origin = 'http://127.0.0.1:' + address.port
  })

  afterAll(async () => {
    if (server.listening) {
      server.closeAllConnections()
      await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve()))
    }
    await db?.end()
    vi.unstubAllGlobals()
  })

  async function send(user?: string, command?: object, requestId = uuid()) {
    return realFetch(origin + '/api/quick-help', {
      method: command ? 'POST' : 'GET',
      headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
      body: command && JSON.stringify({ requestId, command }),
    })
  }

  async function snapshot(response: Promise<Response> | Response) {
    const res = await response
    expect(res.status,res.ok ? undefined : await res.text()).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    return await res.json() as QuickHelpSnapshot
  }

  const topic = 'JavaScript ' + requester.slice(0,8)
  const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  const availability = () => ({
    topic, courseCode: 'cse101', meetingMode: 'online', availableFrom: time(5), availableUntil: time(50),
  })
  const request = () => ({
    ...availability(), title: 'Click event fails', description: 'Private debugging context', durationMins: 15, urgency: 'urgent',
  })

  it('requires a profile and rejects invalid request data', async () => {
    expect(await send()).toHaveProperty('status',401)
    expect(await send(uuid())).toHaveProperty('status',401)
    expect(await send(noProfile)).toHaveProperty('status',403)
    const invalid = [
      { title: '' }, { description: '  ' }, { topic: '' }, { durationMins: 30 }, { meetingMode: 'other' },
      { availableFrom: '2030-02-30T12:00:00Z' }, { availableFrom: '2030-02-22T12:00:00' },
      { availableUntil: time(10) },
    ]
    for (const fields of invalid) {
      expect(await send(requester, { type: 'createRequest', helpRequestId: uuid(), request: { ...request(), ...fields } }))
        .toHaveProperty('status',400)
    }
    const past = { ...request(), availableFrom: time(-60), availableUntil: time(-30) }
    expect(await send(requester, { type: 'createRequest', helpRequestId: uuid(), request: past })).toHaveProperty('status',409)
    expect((await snapshot(send(requester))).requests).toHaveLength(0)
  })

  it('atomically claims, reopens on decline, and opens private details after requester confirmation', async () => {
    const helpRequestId = uuid()
    const create = { type: 'createRequest', helpRequestId, requesterId: otherStudent, workspace: 'showcase', request: request() }
    const createKey = uuid()
    const [a,b] = await Promise.all([snapshot(send(requester,create,createKey)), snapshot(send(requester,create,createKey))])
    for (const data of [a,b]) expect(data.requests).toEqual([
      expect.objectContaining({ id: helpRequestId, requesterId: requester, status: 'open', description: create.request.description }),
    ])
    expect(await send(requester, { ...create, request: { ...create.request, title: 'Changed' } },createKey)).toHaveProperty('status',409)
    expect(await send(requester,create)).toHaveProperty('status',409)

    await Promise.all([firstHelper,secondHelper,showcase].map(userId =>
      snapshot(send(userId,{ type: 'setAvailability', availability: availability(), helperId: requester }))))
    await snapshot(send(otherStudent,{ type: 'setAvailability', availability: { ...availability(), availableUntil: time(12) } }))
    const helperRead = await snapshot(send(firstHelper))
    expect(helperRead.availability[0]).toMatchObject({ topic: topic.toLowerCase(), courseCode: 'CSE101' })
    expect(helperRead.requests[0]).toMatchObject({ id: helpRequestId, status: 'open', description: null, claim: null })
    expect((await snapshot(send(showcase))).requests).toEqual([])
    expect((await snapshot(send(otherStudent))).requests).toEqual([])
    const claim = { type: 'claimRequest', helpRequestId, helperId: requester }
    expect(await send(requester,claim)).toHaveProperty('status',403)
    expect(await send(otherStudent,claim)).toHaveProperty('status',403)
    expect(await send(showcase,claim)).toHaveProperty('status',404)

    const key = uuid()
    const contenders = [firstHelper, secondHelper]
    const race = await Promise.all(contenders.map(userId => send(userId,claim,key)))
    expect(race.map(result => result.status).sort()).toEqual([200,409])
    const winningIndex = race.findIndex(result => result.ok)
    const winner = contenders[winningIndex]
    const nextHelper = contenders[1-winningIndex]
    const pending = (await snapshot(race[winningIndex])).requests[0]
    expect(pending).toMatchObject({ status: 'claimed', description: null, claim: { helperId: winner, status: 'pending' } })
    const claimId = pending.claim!.id
    expect((await snapshot(send(winner,claim,key))).requests[0].claim?.id).toBe(claimId)
    expect((await snapshot(send(nextHelper))).requests).toEqual([])
    expect(await send(winner,{ type: 'acceptClaim', helpRequestId, claimId })).toHaveProperty('status',404)

    const declined = await snapshot(send(requester,{ type: 'declineClaim', helpRequestId, claimId }))
    expect(declined.requests[0]).toMatchObject({ status: 'open', claim: null })
    const replacement = (await snapshot(send(nextHelper,claim))).requests[0].claim!
    expect(await send(requester,{ type: 'acceptClaim', helpRequestId, claimId })).toHaveProperty('status',409)
    const accept = { type: 'acceptClaim', helpRequestId, claimId: replacement.id }
    const acceptKey = uuid()
    await Promise.all([snapshot(send(requester,accept,acceptKey)), snapshot(send(requester,accept,acceptKey))])
    expect((await snapshot(send(nextHelper))).requests[0]).toMatchObject({
      status: 'accepted', description: create.request.description, claim: { id: replacement.id, helperId: nextHelper, status: 'accepted' },
    })
    expect((await snapshot(send(winner))).requests).toEqual([])
    const { rows } = await db!.query<{ event_type: string }>(`
      select event_type from loopswap.quick_help_events where help_request_id=$1 order by created_at`,[helpRequestId])
    expect(rows.map(row => row.event_type)).toEqual(['created','claimed','declined','claimed','accepted'])
  })

  it('enables RLS, denies browser roles direct access, and keeps events append-only', async () => {
    const { rows } = await db!.query(`
      select c.relrowsecurity rls, has_table_privilege('anon',c.oid,'select,insert,update,delete') guest,
        has_table_privilege('authenticated',c.oid,'select,insert,update,delete') browser
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='loopswap' and c.relname in ('quick_help_requests','quick_help_capabilities','quick_help_claims','quick_help_events')`)
    expect(rows).toEqual(Array.from({length: 4}, () => ({ rls: true, guest: false, browser: false })))
    const { rows: [permissions] } = await db!.query(`
      select has_table_privilege('loopswap_api','loopswap.quick_help_events','update,delete') editable`)
    expect(permissions.editable).toBe(false)
  })
})

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import handler from '../api/skill-exchange'
import { defaultDraft, makePost, personas, seed, transition, uuid } from '../src/lib/skillExchange'
import type { CampusSnapshot } from '../src/lib/campusContract'
import { emptyProfileDetails } from '../src/lib/profileDetails'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('skill exchange API with PostgreSQL', () => {
  const ids = Array.from({ length: 12 }, uuid)
  const fixture = ids.slice(0,4)
  const tags = Object.fromEntries(['docker','figma','algorithms','sql','spreadsheets'].map(skill => [skill, skill + '-' + ids[0].slice(0,8)]))
  const names = personas
  const server = createServer(handler)
  let db: Pool
  let origin: string
  const realFetch = globalThis.fetch

  beforeAll(async () => {
    for (const value of [adminUrl!,runtimeUrl!]) {
      const url = new URL(value)
      if (url.hostname !== '127.0.0.1' || url.pathname !== '/loopswap_integration_test') {
        throw Error('Use a disposable local loopswap_integration_test database.')
      }
    }
    db = new Pool({ connectionString: adminUrl })
    vi.stubEnv('LOOPSWAP_DATABASE_URL',runtimeUrl)
    vi.stubEnv('VITE_SUPABASE_URL','http://auth.test')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY','integration-test-placeholder')
    vi.stubGlobal('fetch',async (...args: Parameters<typeof fetch>) => {
      const url = new URL(args[0] instanceof Request ? args[0].url : String(args[0]))
      if (url.hostname !== 'auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','')
      if (url.pathname !== '/auth/v1/user' || !token || !ids.includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {} })
    })
    for (const [index,id] of ids.entries()) {
      await db.query(`insert into auth.users(id,email) values ($1,$2)
        on conflict(email) do update set email = excluded.email`,
      [id,index < 8 ? id + '@campus.example' : names[index-8].toLowerCase() + '@loopswap.example'])
    }
    await db.query(await readFile('supabase/showcase.sql','utf8'))
    await db.query(await readFile('supabase/showcase.sql','utf8'))
    await db.query(await readFile('supabase/contribution_events.sql','utf8'))
    await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Test server did not open.')
    origin = 'http://127.0.0.1:' + address.port
  })

  afterAll(async () => {
    if (server.listening) {
      server.closeAllConnections()
      await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve()))
    }
    await db?.end()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  async function send(user: string | undefined, command?: object, requestId = uuid()) {
    return await realFetch(origin + '/api/skill-exchange', {
      method: command ? 'POST' : 'GET',
      headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
      body: command && JSON.stringify({ requestId, command }),
    })
  }

  async function snapshot(user: string, command?: object, requestId?: string): Promise<CampusSnapshot> {
    const res = await send(user,command,requestId)
    expect(res.status,res.ok ? undefined : await res.text()).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    return await res.json() as CampusSnapshot
  }

  function post(index: number, offer: string, need: string) {
    // Include forged ownership and a workspace selector to verify the server derives both.
    return { type: 'post', workspace: 'showcase', post: { ...defaultDraft,
      id: uuid(), offerSkill: tags[offer], needSkill: tags[need], userId: ids[(index+1)%4], userName: 'forged' } }
  }

  it('creates, reloads, locks, schedules, chats and completes a private three-way ring', async () => {
    expect((await send(undefined)).status).toBe(401)
    expect((await send(uuid())).status).toBe(401)
    expect((await snapshot(fixture[0])).profile).toBeNull()
    await Promise.all(fixture.map((user,i) => snapshot(user,{ type: 'profile', name: names[i] })))
    const before = (await snapshot(fixture[0])).market.counts!
    await Promise.all([
      snapshot(fixture[0],post(0,'docker','figma')),
      snapshot(fixture[1],post(1,'figma','algorithms')),
    ])
    const partner = post(2,'algorithms','docker')
    const key = uuid()
    await Promise.all([snapshot(fixture[2],partner,key),snapshot(fixture[2],partner,key)])
    const records = await Promise.all(fixture.map(user => snapshot(user)))
    expect(records[0].workspace).toBe('campus')
    expect(records[0].market.counts).toEqual({ direct: before.direct, active: before.active + 3 })
    const ring = records[0].market.rings[0]
    expect(ring.members).toHaveLength(3)
    expect(records[1].market.rings[0].id).toBe(ring.id)
    expect(records[3].market.rings).toEqual([])
    expect(records[0].market.intents.find(i => i.id === partner.post.id)?.userId).toBe(fixture[2])
    expect(await send(fixture[3],{ type: 'accept', ringId: ring.id, userId: fixture[0] })).toHaveProperty('status',404)
    expect(await send(fixture[0],{ type: 'simulate', ringId: ring.id })).toHaveProperty('status',403)
    expect(await send(fixture[0],{ type: 'sendMessage', ringId: ring.id, text: 'before lock' })).toHaveProperty('status',409)
    const accept = { type: 'accept', ringId: ring.id }
    const partial = await Promise.all([
      snapshot(fixture[0],accept), snapshot(fixture[0],accept), snapshot(fixture[1],accept),
    ])
    expect(partial.every(result => result.market.rings[0].status === 'proposed')).toBe(true)
    const pending = (await snapshot(fixture[2])).market.rings[0]
    expect(pending.members.filter(member => member.accepted)).toHaveLength(2)
    expect(await send(fixture[2],{ type: 'complete',ringId: ring.id })).toHaveProperty('status',409)
    await Promise.all([snapshot(fixture[2],accept), snapshot(fixture[2],accept)])
    const locked = (await snapshot(fixture[0])).market.rings[0]
    expect(locked.status).toBe('locked')
    expect(locked.members).toHaveLength(3)
    const meetup = { startsAt: new Date(Date.now()+86400000).toISOString(), place: 'Online', link: 'https://example.org/meet' }
    const proposed = await snapshot(fixture[0],{ type: 'proposeMeetup',ringId: ring.id,meetup })
    const first = proposed.market.rings[0].meetup!
    const replacement = (await snapshot(fixture[1],{ type: 'proposeMeetup',ringId: ring.id,meetup })).market.rings[0].meetup!
    expect(replacement.confirmedUserIds).toEqual([fixture[1]])
    expect(await send(fixture[0],{ type: 'confirmMeetup',ringId: ring.id,meetupId: first.id })).toHaveProperty('status',409)
    await Promise.all([fixture[0],fixture[2]].map(user => snapshot(user,{ type: 'confirmMeetup',ringId: ring.id,meetupId: replacement.id })))
    const message = { type: 'sendMessage',ringId: ring.id,text: 'See you at the meetup.',userId: fixture[1] }
    const messageId = uuid()
    await Promise.all([snapshot(fixture[0],message,messageId),snapshot(fixture[0],message,messageId)])
    expect(await send(fixture[3],message)).toHaveProperty('status',404)
    expect((await snapshot(fixture[3])).market.rings.some(result => result.id === ring.id)).toBe(false)
    await Promise.all(fixture.slice(0,3).map(user => snapshot(user,{ type: 'complete',ringId: ring.id })))
    const closed = (await snapshot(fixture[2])).market.rings[0]
    const awards = await db.query<{ points: number }>('select points from loopswap.contribution_events where source_id=$1', [ring.id])
    expect(awards.rows).toHaveLength(3)
    expect(awards.rows.every(row => row.points === 10)).toBe(true)
    expect(closed.status).toBe('completed')
    expect(closed.meetup?.confirmedUserIds).toHaveLength(3)
    expect(closed.messages).toEqual([expect.objectContaining({ text: message.text,userId: fixture[0] })])
    expect(await send(fixture[1],message)).toHaveProperty('status',409)
    expect((await snapshot(fixture[3])).market.rings).toHaveLength(0)
  })

  it('forms two- and four-way rings, releases cancelled members and isolates the seeded workspace', async () => {
    const fixture = ids.slice(4,8)
    await Promise.all(fixture.map((user,i) => snapshot(user,{ type: 'profile', name: names[i] })))
    const first = post(0,'docker','figma')
    await snapshot(fixture[0],first)
    const second = await snapshot(fixture[1],post(1,'figma','docker'))
    const pair = second.market.rings.find(r => r.status === 'proposed')!
    expect(pair.members).toHaveLength(2)
    const declined = await snapshot(fixture[0],{ type: 'cancel',ringId: pair.id })
    expect(declined.market.rings.find(r => r.id === pair.id)?.status).toBe('cancelled')
    expect(declined.market.intents.find(i => i.id === first.post.id)?.status).toBe('withdrawn')
    const released = declined.market.intents.find(i => i.userId === fixture[1] && i.status === 'open')!
    expect(await send(fixture[0],{ type:'withdraw',intentId: released.id })).toHaveProperty('status',409)
    await snapshot(fixture[1],{ type:'withdraw',intentId: released.id })
    await Promise.all([
      snapshot(fixture[0],post(0,'docker','figma')), snapshot(fixture[1],post(1,'figma','algorithms')),
      snapshot(fixture[2],post(2,'algorithms','sql')), snapshot(fixture[3],post(3,'sql','docker')),
    ])
    const quadrilateral = (await snapshot(fixture[3])).market.rings.find(r => r.status === 'proposed')!
    expect(quadrilateral.members).toHaveLength(4)
    expect(await send(fixture[0],{ type:'reset' })).toHaveProperty('status',403)
    const showcaseUser = (await db.query<{id:string}>("select id from auth.users where email='khaled@loopswap.example'")).rows[0].id
    if (!ids.includes(showcaseUser)) ids.push(showcaseUser)
    expect(await send(fixture[0],{ type:'reset',scenario:'three-way' })).toHaveProperty('status',403)
    expect(await send(showcaseUser,{ type:'reset',scenario:'invalid' })).toHaveProperty('status',400)
    const direct = await snapshot(showcaseUser,{ type:'reset',scenario:'direct' })
    expect(direct.market.counts?.direct).toBe(2)
    expect(direct.market.rings.map(ring => ring.members.length)).toEqual([2])
    for (let attempt = 0; attempt < 2; attempt++) {
      const triple = await snapshot(showcaseUser,{ type:'reset',scenario:'three-way' })
      expect(triple.market.counts?.direct).toBe(0)
      expect(triple.market.rings.map(ring => ring.members.length)).toEqual([3])
      expect(triple.market.intents).toHaveLength(5)
    }
    const sandbox = await snapshot(showcaseUser,{ type:'reset' })
    expect(sandbox.workspace).toBe('showcase')
    expect(sandbox.market.intents).toHaveLength(4)
    expect((await snapshot(fixture[3])).market.rings.some(r => r.id === quadrilateral.id)).toBe(true)
    await Promise.all(fixture.map(user => snapshot(user,{ type:'accept',ringId:quadrilateral.id })))
    await snapshot(fixture[3],{ type:'sendMessage',ringId:quadrilateral.id,text:'I can still meet.' })
    const cancelled = await snapshot(fixture[0],{ type:'cancel',ringId:quadrilateral.id })
    const pastRing = cancelled.market.rings.find(r => r.id === quadrilateral.id)
    expect(pastRing?.status).toBe('cancelled')
    expect(pastRing?.messages?.[0].text).toBe('I can still meet.')
    expect((await send(fixture[1],{ type:'sendMessage',ringId:quadrilateral.id,text:'Too late' })).status).toBe(409)
    expect(cancelled.market.intents.filter(i => quadrilateral.members.some(m => m.intentId === i.id) && i.status === 'open')).toHaveLength(3)
    expect((await db.query('select count(*)::int as awards from loopswap.contribution_events where source_id=$1', [quadrilateral.id])).rows[0].awards).toBe(0)
  })

  it('awards ten points to every member of a completed direct swap and a completed four-person ring', async () => {
    const people = Array.from({ length: 4 }, uuid)
    for (const id of people) {
      await db.query('insert into auth.users(id,email) values ($1,$2)', [id, id + '@campus.example'])
      ids.push(id)
    }
    await Promise.all(people.map((user, index) => snapshot(user, { type: 'profile', name: 'Award ' + index })))
    const skill = (name: string) => name + '-award-' + people[0].slice(0, 8)
    await snapshot(people[0], { type: 'post', post: { ...defaultDraft, id: uuid(), offerSkill: skill('left'), needSkill: skill('right') } })
    const pair = (await snapshot(people[1], { type: 'post', post: { ...defaultDraft, id: uuid(), offerSkill: skill('right'), needSkill: skill('left') } }))
      .market.rings.find(ring => ring.status === 'proposed' && ring.members.length === 2)!
    await snapshot(people[0], { type: 'accept', ringId: pair.id })
    await snapshot(people[1], { type: 'accept', ringId: pair.id })
    await snapshot(people[0], { type: 'complete', ringId: pair.id })
    expect((await db.query('select count(*)::int as awards from loopswap.contribution_events where source_id=$1', [pair.id])).rows[0].awards).toBe(0)
    const done = uuid()
    await snapshot(people[1], { type: 'complete', ringId: pair.id }, done)
    await snapshot(people[1], { type: 'complete', ringId: pair.id }, done)
    const pairAwards = await db.query<{ points: number }>('select points from loopswap.contribution_events where source_id=$1', [pair.id])
    expect(pairAwards.rows.map(row => row.points)).toEqual([10, 10])
    const members = people
    const offers = ['north', 'east', 'south', 'west']
    for (const [index, user] of members.entries()) {
      await snapshot(user, { type: 'post', post: { ...defaultDraft, id: uuid(), offerSkill: skill(offers[index]), needSkill: skill(offers[(index + 1) % 4]) } })
    }
    const quad = (await snapshot(people[3])).market.rings.find(ring => ring.members.length === 4 && ring.status === 'proposed')!
    for (const user of members) await snapshot(user, { type: 'accept', ringId: quad.id })
    for (const user of members) await snapshot(user, { type: 'complete', ringId: quad.id })
    const quadAwards = await db.query<{ points: number }>('select points from loopswap.contribution_events where source_id=$1', [quad.id])
    expect(quadAwards.rows.map(row => row.points)).toEqual([10, 10, 10, 10])
  })

  it('updates only the signed-in profile and keeps profile details private', async () => {
    const [owner,other] = fixture
    await snapshot(owner,{ type:'profile',name:'Profile owner' })
    await snapshot(other,{ type:'profile',name:'Other participant' })
    const details = { ...emptyProfileDetails, studentId:'25-12345-1', department:'CSE', courses:['cse101','CSE101'],
      teachSkills:['TypeScript'], availability:'After class' }
    const command = { type:'updateProfile',name:'Updated name',userId:other,workspace:'showcase',details }
    const key = uuid()
    const first = await snapshot(owner,command,key)
    const retried = await snapshot(owner,command,key)
    expect(first.profile).toMatchObject({ id:owner, name:'Updated name', details:{ ...details,courses:['CSE101'] } })
    expect(retried.profile).toEqual(first.profile)
    expect((await snapshot(other)).profile?.details?.studentId).toBe('')
    expect(JSON.stringify(first.market)).not.toContain(details.studentId)
    expect(await send(owner,{ ...command, details:{ ...details,meetingPreference:'unknown' } })).toHaveProperty('status',400)
    const showcase = ids[8]
    expect(await send(showcase,command)).toHaveProperty('status',400)
  })

  it('denies direct browser access while allowing independent guest RPCs with coordination', async () => {
    const guest = await db.connect()
    try {
      await guest.query('begin')
      await guest.query('set local role anon')
      for (const table of ['public.swap_intents','loopswap.messages','loopswap.student_profile_details']) {
        const {rows} = await guest.query(`select has_table_privilege(current_user,c.oid,'select') allowed
          from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname || '.' || c.relname = $1`,[table])
        expect(rows[0].allowed).toBe(false)
      }
      const initial = seed()
      let market = transition(initial,{ type:'post',post:makePost(initial.profiles[0],{ ...defaultDraft, offerSkill:'Docker', needSkill:'Figma' },uuid()) })
      const ringId = market.rings[0].id
      const userId = initial.profiles[0].id
      market = transition(market,{ type:'simulate',ringId,userId })
      market = transition(market,{ type:'sendMessage',ringId,userId,text:'Guest-only message' })
      const id = uuid()
      const other = uuid()
      await guest.query('select public.loopswap_save($1,0,$2)',[id,market])
      await guest.query('select public.loopswap_save($1,0,$2)',[other,seed()])
      const loaded = await guest.query('select public.loopswap_read($1) snapshot',[id])
      expect(loaded.rows[0].snapshot.market.rings[0].messages[0].text).toBe('Guest-only message')
      expect((await guest.query('select public.loopswap_read($1) snapshot',[uuid()])).rows[0].snapshot).toBeNull()
      const reset = { ...transition(market,{ type:'reset' }), reset:true }
      await guest.query('select public.loopswap_save($1,1,$2)',[id,reset])
      expect((await guest.query('select public.loopswap_read($1) snapshot',[other])).rows[0].snapshot.revision).toBe(1)
      expect((await guest.query('select public.loopswap_read($1) snapshot',[id])).rows[0].snapshot.market.rings).toEqual([])
    } finally {
      await guest.query('rollback')
      guest.release()
    }
  })
})

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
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
  const [compRequester, volunteer, paidHelper, bothHelper, outsider] = Array.from({ length: 5 }, uuid)
  const compUsers = [compRequester, volunteer, paidHelper, bothHelper, outsider]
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
      if (url.pathname !== '/auth/v1/user' || !token || ![...profiles,noProfile,...compUsers].includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', user_metadata: {} })
    })
    await db.query(await readFile('supabase/contribution_events.sql','utf8'))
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

    const viewer = await snapshot(send(otherStudent))
    expect(viewer.requests).toEqual([])
    expect(viewer.discovery).toEqual([expect.objectContaining({ id: helpRequestId, title: create.request.title, canClaim: false })])
    expect(JSON.stringify(viewer.discovery)).not.toContain(create.request.description)
    expect(viewer.discovery?.[0]).not.toHaveProperty('description')
    expect(viewer.discovery?.[0]).not.toHaveProperty('handoffNote')
    expect((await snapshot(send(showcase))).discovery).toEqual([])
    expect((await snapshot(send(requester))).discovery).toEqual([])

    await Promise.all([firstHelper,secondHelper,showcase].map(userId =>
      snapshot(send(userId,{ type: 'setAvailability', availability: {
        ...availability(), courseCode: userId === secondHelper ? 'CSE999' : 'CSE101',
      }, helperId: requester }))))
    await snapshot(send(otherStudent,{ type: 'setAvailability', availability: { ...availability(), availableUntil: time(12) } }))
    const helperRead = await snapshot(send(firstHelper))
    expect(helperRead.discovery?.[0]).toMatchObject({ id: helpRequestId, canClaim: true })
    expect(helperRead.availability[0]).toMatchObject({ topic: topic.toLowerCase(), courseCode: 'CSE101' })
    expect(helperRead.requests[0]).toMatchObject({ id: helpRequestId, status: 'open', description: null, claim: null })
    expect(helperRead.requests[0].recommendations).toEqual([])
    const recommendations = (await snapshot(send(requester))).requests[0].recommendations
    expect(recommendations.map(item => item.id)).toEqual([firstHelper,secondHelper])
    expect(recommendations[0].reasons).toContain('Same course')
    expect(recommendations[1].reasons).not.toContain('Same course')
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

  it('schedules, chats, starts, and resolves a private session across reloads', async () => {
    const draft = { ...request(), topic: topic + ' session' }
    const helpRequestId = uuid()
    const get = (data: QuickHelpSnapshot) => data.requests.find(item => item.id === helpRequestId)!
    await snapshot(send(firstHelper,{ type: 'setAvailability', availability: draft }))
    await snapshot(send(requester,{ type: 'createRequest', helpRequestId, request: draft }))
    const claimed = (await snapshot(send(firstHelper,{ type: 'claimRequest', helpRequestId })))
    const target = { helpRequestId, claimId: get(claimed).claim!.id }
    const chat = { ...target, type: 'sendMessage', text: 'Here is my example.' }
    expect(await send(firstHelper,chat)).toHaveProperty('status',404)
    const accepted = get(await snapshot(send(requester,{ ...target, type: 'acceptClaim' })))
    expect(accepted.session).toMatchObject({ status:'awaiting_meetup',meetup:null,messages:[] })
    expect(await send(requester,{ ...target, type: 'startSession' })).toHaveProperty('status',409)
    expect(await send(secondHelper,chat)).toHaveProperty('status',404)
    expect(await send(showcase,chat)).toHaveProperty('status',404)

    const meetup = { startsAt: time(20), place:'Online', link:'https://example.org/session' }
    const proposal = { ...target, type:'proposeMeetup', meetup }
    expect(await send(requester,{ ...proposal, meetup: { ...meetup, startsAt: time(47) } })).toHaveProperty('status',409)
    const first = get(await snapshot(send(requester,proposal))).session!.meetup!
    const replacement = get(await snapshot(send(firstHelper,proposal))).session!.meetup!
    expect(replacement.confirmedUserIds).toEqual([firstHelper])
    expect(await send(requester,{ ...target, type:'confirmMeetup', meetupId:first.id })).toHaveProperty('status',409)
    const confirm = { ...target, type:'confirmMeetup', meetupId:replacement.id }
    const scheduled = get(await snapshot(send(requester,confirm)))
    expect(scheduled.session).toMatchObject({status:'scheduled',meetup:{confirmedUserIds:[firstHelper,requester]}})

    const overlappingId = uuid()
    await snapshot(send(otherStudent,{ type:'createRequest', helpRequestId: overlappingId, request:draft }))
    const overlap = (await snapshot(send(firstHelper,{ type:'claimRequest', helpRequestId:overlappingId })))
      .requests.find(item => item.id === overlappingId)!.claim!
    await snapshot(send(otherStudent,{ type:'acceptClaim', helpRequestId:overlappingId, claimId:overlap.id }))
    expect(await send(otherStudent,{ type:'proposeMeetup', helpRequestId:overlappingId, claimId:overlap.id, meetup }))
      .toHaveProperty('status',409)

    const messageId = uuid()
    await Promise.all([snapshot(send(firstHelper,chat,messageId)), snapshot(send(firstHelper,chat,messageId))])
    expect(get(await snapshot(send(requester))).session!.messages).toEqual([
      expect.objectContaining({text:chat.text,userId:firstHelper}),
    ])
    expect((await snapshot(send(secondHelper))).requests.some(item => item.id === helpRequestId)).toBe(false)
    await snapshot(send(firstHelper,{ ...target, type:'startSession' }))
    expect(await send(requester,{ ...target, type:'markHelpProvided' })).toHaveProperty('status',403)
    await snapshot(send(firstHelper,{ ...target, type:'markHelpProvided' }))
    expect(await send(firstHelper,{ ...target, type:'confirmResolved' })).toHaveProperty('status',403)
    const reopened = get(await snapshot(send(requester,{ ...target, type:'requestMoreHelp' })))
    expect(reopened.session?.status).toBe('in_progress')
    await snapshot(send(firstHelper,{ ...target, type:'markHelpProvided' }))
    await snapshot(send(requester,{ ...target, type:'confirmResolved' }))
    const helpAwards = await db!.query<{ user_id: string; points: number }>(
      'select user_id, points from loopswap.contribution_events where source_id=$1', [target.claimId])
    expect(helpAwards.rows).toEqual([{ user_id: firstHelper, points: 10 }])
    const resolved = get(await snapshot(send(firstHelper)))
    expect(resolved.status).toBe('resolved')
    expect(resolved.session?.status).toBe('resolved')
    expect(resolved.session?.history.map(event => event.type)).toEqual([
      'claimed','accepted','meetup_proposed','meetup_proposed','scheduled','started',
      'help_provided','needs_more_help','help_provided','resolved',
    ])
    expect(await send(firstHelper,chat)).toHaveProperty('status',409)
  })

  it('relays twice, finds new claimants, and keeps each assignment chat private', async () => {
    const helpRequestId = uuid()
    const draft = { ...request(), topic: topic + ' relay' }
    const get = (data: QuickHelpSnapshot) => data.requests.find(item => item.id === helpRequestId)!
    const declare = (userId: string) => snapshot(send(userId,{ type:'setAvailability', availability:draft }))
    const claimRequest = { type:'claimRequest',helpRequestId }
    await declare(firstHelper)
    await snapshot(send(requester,{ type:'createRequest',helpRequestId,request:draft }))
    const first = get(await snapshot(send(firstHelper,claimRequest))).claim!
    const firstTarget = { helpRequestId, claimId:first.id }
    const relay = { ...firstTarget, type:'relayHelp', note:'First handoff. Check the listener registration.' }
    expect(await send(firstHelper,relay)).toHaveProperty('status',404)
    await snapshot(send(requester,{ ...firstTarget,type:'acceptClaim' }))
    expect(await send(requester,relay)).toHaveProperty('status',403)
    expect(await send(showcase,relay)).toHaveProperty('status',404)
    expect(await send(firstHelper,{ ...relay,note:'  ' })).toHaveProperty('status',400)
    expect(await send(firstHelper,{ ...relay,note:'x'.repeat(601) })).toHaveProperty('status',400)
    const firstText = 'Private discussion with the first helper.'
    await snapshot(send(firstHelper,{ ...firstTarget,type:'sendMessage',text:firstText }))
    const relayKey = uuid()
    await Promise.all([snapshot(send(firstHelper,relay,relayKey)),snapshot(send(firstHelper,relay,relayKey))])
    expect((await db!.query('select count(*)::int as awards from loopswap.contribution_events where source_id=$1', [first.id])).rows[0].awards).toBe(0)
    const open = get(await snapshot(send(requester)))
    expect(open).toMatchObject({status:'open',relayed:true,claim:null,session:null,handoffNote:relay.note})
    expect(open.recommendations).toEqual([])
    const previous = get(await snapshot(send(firstHelper)))
    expect(previous.canClaim).toBe(false)
    expect(previous.pastSessions[0].session).toMatchObject({
      status:'relayed',messages:[expect.objectContaining({text:firstText})],
    })
    expect(previous.pastSessions[0].session.history.filter(event => event.type==='relayed'))
      .toEqual([expect.objectContaining({note:relay.note})])
    expect(await send(firstHelper,claimRequest)).toHaveProperty('status',403)
    expect(await send(firstHelper,{ ...firstTarget,type:'sendMessage',text:'Too late' })).toHaveProperty('status',404)

    const nextHelpers = [secondHelper,otherStudent]
    await Promise.all(nextHelpers.map(declare))
    const discover = get(await snapshot(send(secondHelper)))
    expect(discover).toMatchObject({canClaim:true,relayed:true,handoffNote:null,description:null,pastSessions:[]})
    expect(get(await snapshot(send(requester))).recommendations.map(helper => helper.id).sort()).toEqual([...nextHelpers].sort())
    const race = await Promise.all(nextHelpers.map(userId => send(userId,claimRequest)))
    expect(race.map(response => response.status).sort()).toEqual([200,409])
    const winner = race.findIndex(response => response.ok)
    const second = nextHelpers[winner]
    const third = nextHelpers[1-winner]
    const pending = get(await snapshot(race[winner]))
    const secondTarget = { helpRequestId,claimId:pending.claim!.id }
    expect(pending).toMatchObject({handoffNote:null,description:null,session:null,pastSessions:[]})
    await snapshot(send(requester,{ ...secondTarget,type:'acceptClaim' }))
    const accepted = get(await snapshot(send(second)))
    expect(accepted).toMatchObject({
      handoffNote:relay.note,description:draft.description,session:{messages:[]},pastSessions:[],
    })
    const formerHelper = get(await snapshot(send(firstHelper)))
    expect(formerHelper).toMatchObject({handoffNote:null,claim:null,session:null})
    expect(formerHelper.pastSessions.map(record => record.claimId)).toEqual([first.id])
    const secondText = 'Private discussion with the second helper.'
    await snapshot(send(second,{ ...secondTarget,type:'sendMessage',text:secondText }))
    const finalNote = 'Second handoff. Reproduce it in the browser console.'
    await snapshot(send(second,{ ...secondTarget,type:'relayHelp',note:finalNote }))
    expect(get(await snapshot(send(requester))).recommendations.map(helper => helper.id)).toEqual([third])

    const finalClaim = get(await snapshot(send(third,claimRequest))).claim!
    await snapshot(send(requester,{ helpRequestId,claimId:finalClaim.id,type:'acceptClaim' }))
    const takeover = get(await snapshot(send(third)))
    expect(takeover).toMatchObject({handoffNote:finalNote,session:{messages:[]},pastSessions:[]})
    expect(JSON.stringify(takeover)).not.toContain(relay.note)
    expect(JSON.stringify(takeover)).not.toContain(firstText)
    expect(JSON.stringify(takeover)).not.toContain(secondText)

    const cancel = { helpRequestId,type:'cancelRequest' }
    expect(await send(third,cancel)).toHaveProperty('status',404)
    const cancelled = get(await snapshot(send(requester,cancel)))
    expect(cancelled).toMatchObject({status:'cancelled',session:null,claim:null,canClaim:false,recommendations:[]})
    expect(cancelled.pastSessions.map(record => record.session.status)).toEqual(['cancelled','relayed','relayed'])
    expect(get(await snapshot(send(third))).pastSessions).toEqual([
      expect.objectContaining({claimId:finalClaim.id,session:expect.objectContaining({status:'cancelled',messages:[]})}),
    ])
    expect(await send(third,claimRequest)).toHaveProperty('status',404)
  })

  it('cancels an open request and records the cancellation once across retries', async () => {
    const helpRequestId = uuid()
    const draft = { ...request(),topic:topic+' cancelled' }
    await snapshot(send(requester,{ type:'createRequest',helpRequestId,request:draft }))
    const cancel = { type:'cancelRequest',helpRequestId }
    const requestId = uuid()
    const cancelled = (await snapshot(send(requester,cancel,requestId))).requests.find(item => item.id===helpRequestId)
    expect(cancelled).toMatchObject({status:'cancelled',pastSessions:[]})
    await snapshot(send(requester,cancel,requestId))
    const { rows } = await db!.query(`
      select event_type,claim_id from loopswap.quick_help_events
      where help_request_id=$1 order by created_at`, [helpRequestId])
    expect(rows).toEqual([{event_type:'created',claim_id:null},{event_type:'cancelled',claim_id:null}])
  })

  it('enables RLS, denies browser roles direct access, and keeps events append-only', async () => {
    const { rows } = await db!.query(`
      select c.relrowsecurity rls, has_table_privilege('anon',c.oid,'select,insert,update,delete') guest,
        has_table_privilege('authenticated',c.oid,'select,insert,update,delete') browser
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='loopswap' and c.relname in ('quick_help_requests','quick_help_capabilities','quick_help_claims',
        'quick_help_events','quick_help_sessions','quick_help_messages')`)
    expect(rows).toEqual(Array.from({length: 6}, () => ({ rls: true, guest: false, browser: false })))
    const { rows: [permissions] } = await db!.query(`
      select has_table_privilege('loopswap_api','loopswap.quick_help_events','update,delete') editable`)
    expect(permissions.editable).toBe(false)
  })

  describe('compensation rules and fee agreements', () => {
  beforeAll(async () => {
    for (const [index, userId] of compUsers.entries()) {
      await db!.query('insert into auth.users(id,email) values ($1,$2) on conflict do nothing', [userId,userId + '@comp.example'])
      await db!.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3) on conflict do nothing',
        [userId,'campus','Compensation tester ' + index])
    }
  })

  const stamp = uuid().slice(0,8)
  const topic = 'Compensation ' + stamp
  const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  const base = { topic, courseCode: null, meetingMode: 'online', availableFrom: time(5), availableUntil: time(90) }
  const availability = (helpMode: 'volunteer' | 'paid' | 'both', defaultRateBdt: number | null = null) =>
    ({ ...base, helpMode, defaultRateBdt })
  const request = (compensation: 'free' | 'paid' | 'either', maxBudgetBdt: number | null = null) =>
    ({ ...base, helpMode: 'volunteer', defaultRateBdt: null, title: 'Help me ' + stamp, description: 'Compensation test request',
      durationMins: 15 as const, urgency: 'normal' as const, compensation, maxBudgetBdt })

  async function setupHelpers() {
    await snapshot(send(volunteer,{ type: 'setAvailability', availability: availability('volunteer') }))
    await snapshot(send(paidHelper,{ type: 'setAvailability', availability: availability('paid',200) }))
    await snapshot(send(bothHelper,{ type: 'setAvailability', availability: availability('both',150) }))
  }
  async function postRequest(compensation: 'free' | 'paid' | 'either', maxBudgetBdt: number | null = null) {
    const helpRequestId = uuid()
    await snapshot(send(compRequester,{ type: 'createRequest', helpRequestId, request: request(compensation,maxBudgetBdt) }))
    return helpRequestId
  }
  const claim = (helpRequestId: string, proposedFeeBdt: number | null) =>
    ({ type: 'claimRequest', helpRequestId, proposedFeeBdt })
  async function claimerSnapshot(user: string, helpRequestId: string) {
    const data = await snapshot(send(user))
    return data.requests.find(item => item.id === helpRequestId)
  }

  it('enforces the compensation eligibility matrix', async () => {
    await setupHelpers()
    const freeId = await postRequest('free')
    const freeView = await snapshot(send(compRequester))
    const freeRecs = freeView.requests.find(item => item.id === freeId)!.recommendations
    expect(freeRecs.map(item => item.id).sort()).toEqual([bothHelper,volunteer].sort())
    expect(freeRecs.find(item => item.id === paidHelper)).toBeUndefined()
    expect(freeRecs.find(item => item.id === volunteer)).toMatchObject({ tier: 'best', semantic: false, helpMode: 'volunteer' })
    expect(await send(volunteer,claim(freeId,null))).toHaveProperty('status',200)

    const paidId = await postRequest('paid')
    const paidView = await snapshot(send(compRequester))
    const paidRecs = paidView.requests.find(item => item.id === paidId)!.recommendations
    expect(paidRecs.map(item => item.id).sort()).toEqual([bothHelper,paidHelper].sort())
    expect((await snapshot(send(volunteer))).discovery?.find(item => item.id === paidId)?.canClaim ?? false).toBe(false)

    const eitherId = await postRequest('either')
    const eitherView = await snapshot(send(compRequester))
    expect(eitherView.requests.find(item => item.id === eitherId)!.recommendations).toHaveLength(3)
  })

  it('validates fee rules on claims', async () => {
    const freeId = await postRequest('free')
    expect(await send(volunteer,claim(freeId,100))).toHaveProperty('status',400)

    const paidId = await postRequest('paid',300)
    expect(await send(paidHelper,claim(paidId,null))).toHaveProperty('status',400)
    expect(await send(paidHelper,claim(paidId,0))).toHaveProperty('status',400)
    expect(await send(paidHelper,claim(paidId,301))).toHaveProperty('status',400)
    expect(await send(paidHelper,claim(paidId,250))).toHaveProperty('status',200)

    const eitherId = await postRequest('either')
    expect(await send(volunteer,claim(eitherId,100))).toHaveProperty('status',400)
    expect(await send(volunteer,claim(eitherId,null))).toHaveProperty('status',200)
  })

  it('copies proposed fee to agreed on acceptance and locks it', async () => {
    const paidId = await postRequest('paid')
    await snapshot(send(paidHelper,claim(paidId,180)))
    const claimId = (await claimerSnapshot(paidHelper,paidId))!.claim!.id
    await snapshot(send(compRequester,{ type: 'acceptClaim', helpRequestId: paidId, claimId }))
    const view = (await claimerSnapshot(paidHelper,paidId))!.claim!
    expect(view).toMatchObject({ status: 'accepted', proposedFeeBdt: 180, agreedFeeBdt: 180 })
    expect(view.feeAgreedAt).toBeTruthy()
    const { rows } = await db!.query(
      'select agreed_fee_bdt agreed, fee_agreed_at from loopswap.quick_help_claims where id=$1', [claimId])
    expect(rows[0].agreed).toBe(180)
    // outsiders never see the fee fields
    expect((await snapshot(send(outsider))).requests.find(item => item.id === paidId)).toBeUndefined()
  })

  it('runs the mutual fee revision flow', async () => {
    const paidId = await postRequest('paid')
    await snapshot(send(paidHelper,claim(paidId,180)))
    const claimId = (await claimerSnapshot(paidHelper,paidId))!.claim!.id
    const target = { helpRequestId: paidId, claimId }
    await snapshot(send(compRequester,{ ...target, type: 'acceptClaim' }))

    expect(await send(paidHelper,{ ...target, type: 'confirmFeeRevision' })).toHaveProperty('status',409)
    await snapshot(send(paidHelper,{ ...target, type: 'proposeFeeRevision', feeBdt: 220 }))
    let view = (await claimerSnapshot(paidHelper,paidId))!.claim!
    expect(view).toMatchObject({ feeRevisionBdt: 220, feeRevisionBy: paidHelper, agreedFeeBdt: 180 })
    expect(await send(paidHelper,{ ...target, type: 'confirmFeeRevision' })).toHaveProperty('status',403)
    await snapshot(send(compRequester,{ ...target, type: 'confirmFeeRevision' }))
    view = (await claimerSnapshot(compRequester,paidId))!.claim!
    expect(view).toMatchObject({ agreedFeeBdt: 220, feeRevisionBdt: null })

    await snapshot(send(compRequester,{ ...target, type: 'proposeFeeRevision', feeBdt: 150 }))
    await snapshot(send(paidHelper,{ ...target, type: 'declineFeeRevision' }))
    view = (await claimerSnapshot(paidHelper,paidId))!.claim!
    expect(view).toMatchObject({ agreedFeeBdt: 220, feeRevisionBdt: null })
  })

  it('rejects invalid compensation input and volunteer rates', async () => {
    expect(await send(compRequester,{ type: 'createRequest', helpRequestId: uuid(),
      request: { ...request('free'), compensation: 'cash' } })).toHaveProperty('status',400)
    expect(await send(compRequester,{ type: 'createRequest', helpRequestId: uuid(),
      request: { ...request('free'), maxBudgetBdt: 100 } })).toHaveProperty('status',400)
    expect(await send(volunteer,{ type: 'setAvailability',
      availability: { ...availability('volunteer'), defaultRateBdt: 100 } })).toHaveProperty('status',400)
    expect(await send(volunteer,{ type: 'setAvailability',
      availability: { ...availability('volunteer'), helpMode: 'sometimes' } })).toHaveProperty('status',400)
  })

  it('requires a fresh fee after relay and keeps the old one archived', async () => {
    const paidId = await postRequest('paid')
    await snapshot(send(paidHelper,claim(paidId,180)))
    const firstClaim = (await claimerSnapshot(paidHelper,paidId))!.claim!.id
    const first = { helpRequestId: paidId, claimId: firstClaim }
    await snapshot(send(compRequester,{ ...first, type: 'acceptClaim' }))
    await snapshot(send(paidHelper,{ ...first, type: 'relayHelp', note: 'Could not solve it, try another angle.' }))
    expect(await send(paidHelper,claim(paidId,150))).toHaveProperty('status',403)
    await snapshot(send(bothHelper,claim(paidId,160)))
    const second = (await claimerSnapshot(bothHelper,paidId))!.claim!
    expect(second.proposedFeeBdt).toBe(160)
    expect(second.agreedFeeBdt).toBeNull()
    await snapshot(send(compRequester,{ type: 'acceptClaim', helpRequestId: paidId, claimId: second.id }))
    const view = (await claimerSnapshot(bothHelper,paidId))!.claim!
    expect(view.agreedFeeBdt).toBe(160)
  })

  })
})

import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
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
  const [inviteRequester, invitedOne, invitedTwo, bystander, outsiderHelper] = Array.from({ length: 5 }, uuid)
  const inviteUsers = [inviteRequester, invitedOne, invitedTwo, bystander, outsiderHelper]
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
      if (url.pathname !== '/auth/v1/user' || !token || ![...profiles,noProfile,...compUsers,...inviteUsers].includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {} })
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

  // These tests share a few students, so move their earlier requests out of the hourly limit.
  beforeEach(async () => {
    await db!.query(`update loopswap.quick_help_requests set created_at=created_at-interval '2 hours' where requester_id=any($1::uuid[])`,
      [[...profiles,...compUsers,...inviteUsers]])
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

  it('claims through invitations, forwards on decline, and opens private details after confirmation', async () => {
    const helpRequestId = uuid()
    const create = { type: 'createRequest', helpRequestId, requesterId: otherStudent, workspace: 'showcase', request: request() }
    const createKey = uuid()
    const [a,b] = await Promise.all([snapshot(send(requester,create,createKey)), snapshot(send(requester,create,createKey))])
    for (const data of [a,b]) expect(data.requests).toEqual([
      expect.objectContaining({ id: helpRequestId, requesterId: requester, status: 'open', description: create.request.description }),
    ])
    expect(await send(requester, { ...create, request: { ...create.request, title: 'Changed' } },createKey)).toHaveProperty('status',409)
    expect(await send(requester,create)).toHaveProperty('status',409)

    // Helpers are registered first, so this request has invitable candidates and stays private:
    // without an invitation nobody sees anything, even with matching availability.
    await Promise.all([firstHelper,secondHelper,showcase].map(userId =>
      snapshot(send(userId,{ type: 'setAvailability', availability: {
        ...availability(), courseCode: userId === secondHelper ? 'CSE999' : 'CSE101',
      }, helperId: requester }))))
    await snapshot(send(otherStudent,{ type: 'setAvailability', availability: { ...availability(), availableUntil: time(12) } }))
    const viewer = await snapshot(send(otherStudent))
    expect(viewer.requests).toEqual([])
    expect(viewer.discovery).toEqual([])
    expect((await snapshot(send(showcase))).discovery).toEqual([])
    expect((await snapshot(send(requester))).discovery).toEqual([])

    const helperRead = await snapshot(send(firstHelper))
    expect(helperRead.discovery).toEqual([])
    expect(helperRead.availability[0]).toMatchObject({ topic: topic.toLowerCase(), courseCode: 'CSE101' })
    const recommendations = (await snapshot(send(requester))).requests[0].recommendations
    expect(recommendations.map(item => item.id)).toEqual([firstHelper,secondHelper])
    expect(recommendations[0].reasons).toContain('Same course')
    expect(recommendations[1].reasons).not.toContain('Same course')
    expect((await snapshot(send(showcase))).requests).toEqual([])
    expect((await snapshot(send(otherStudent))).requests).toEqual([])
    const claim = { type: 'claimRequest', helpRequestId, helperId: requester }
    expect(await send(requester,claim)).toHaveProperty('status',403)
    expect(await send(otherStudent,claim)).toHaveProperty('status',403)
    expect(await send(firstHelper,claim)).toHaveProperty('status',403)
    expect(await send(showcase,claim)).toHaveProperty('status',404)

    // The requester chooses the order; only the first helper can answer.
    await snapshot(send(requester,{ type: 'inviteHelpers', helpRequestId, helperIds: [firstHelper,secondHelper], responseMins: 30 }))
    const invitedView = (await snapshot(send(firstHelper))).requests[0]
    expect(invitedView).toMatchObject({ id: helpRequestId, status: 'open', description: null, canClaim: true,
      invitation: { status: 'pending' } })
    expect(invitedView.recommendations).toEqual([])
    expect((await snapshot(send(secondHelper))).requests).toEqual([])
    expect(await send(secondHelper,claim)).toHaveProperty('status',403)

    const key = uuid()
    const first = await snapshot(send(firstHelper,claim,key))
    const pending = first.requests[0]
    expect(pending).toMatchObject({ status: 'claimed', description: null, claim: { helperId: firstHelper, status: 'pending' } })
    const claimId = pending.claim!.id
    expect((await snapshot(send(firstHelper,claim,key))).requests[0].claim?.id).toBe(claimId)
    // While the requester reviews, the queue is frozen: the next helper still sees nothing.
    expect((await snapshot(send(secondHelper))).requests).toEqual([])
    expect(await send(secondHelper,claim)).toHaveProperty('status',409)
    expect(await send(firstHelper,{ type: 'acceptClaim', helpRequestId, claimId })).toHaveProperty('status',404)

    const declined = await snapshot(send(requester,{ type: 'declineClaim', helpRequestId, claimId }))
    expect(declined.requests[0]).toMatchObject({ status: 'open', claim: null })
    // Passing on the first helper hands the request to the next one in the queue.
    expect((await snapshot(send(firstHelper))).requests).toEqual([])
    const replacementView = (await snapshot(send(secondHelper))).requests[0]
    expect(replacementView).toMatchObject({ canClaim: true, invitation: { status: 'pending' } })
    const replacement = (await snapshot(send(secondHelper,claim))).requests[0].claim!
    expect(await send(requester,{ type: 'acceptClaim', helpRequestId, claimId })).toHaveProperty('status',409)
    const accept = { type: 'acceptClaim', helpRequestId, claimId: replacement.id }
    const acceptKey = uuid()
    await Promise.all([snapshot(send(requester,accept,acceptKey)), snapshot(send(requester,accept,acceptKey))])
    expect((await snapshot(send(secondHelper))).requests[0]).toMatchObject({
      status: 'accepted', description: create.request.description, claim: { id: replacement.id, helperId: secondHelper, status: 'accepted' },
    })
    expect((await snapshot(send(firstHelper))).requests).toEqual([])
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
    await snapshot(send(requester,{ type: 'inviteHelpers', helpRequestId, helperIds: [firstHelper], responseMins: 30 }))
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
    await snapshot(send(otherStudent,{ type: 'inviteHelpers', helpRequestId: overlappingId, helperIds: [firstHelper], responseMins: 30 }))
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
    const inviteHelpers = (helperIds: string[]) => snapshot(send(requester,
      { type:'inviteHelpers',helpRequestId,helperIds,responseMins:30 }))
    await declare(firstHelper)
    await snapshot(send(requester,{ type:'createRequest',helpRequestId,request:draft }))
    await inviteHelpers([firstHelper])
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
    expect(get(await snapshot(send(secondHelper)))).toBeUndefined()
    expect(get(await snapshot(send(requester))).recommendations.map(helper => helper.id).sort()).toEqual([...nextHelpers].sort())
    await inviteHelpers(nextHelpers)
    const discover = get(await snapshot(send(secondHelper)))
    expect(discover).toMatchObject({canClaim:true,relayed:true,handoffNote:null,description:null,pastSessions:[]})
    // Only the first pick can answer; the other is queued behind them.
    expect(await send(otherStudent,claimRequest)).toHaveProperty('status',403)
    const second = secondHelper
    const third = otherStudent
    const pending = get(await snapshot(send(second,claimRequest)))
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
    // The third helper's first invitation was cancelled before their turn, so they can be invited again.
    expect(get(await snapshot(send(requester))).recommendations.map(helper => helper.id)).toEqual([third])
    await inviteHelpers([third])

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
  const invite = (helpRequestId: string, helperIds: string[]) => snapshot(send(compRequester,
    { type: 'inviteHelpers', helpRequestId, helperIds, responseMins: 30 }))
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
    expect(await send(compRequester,{ type: 'inviteHelpers', helpRequestId: freeId, helperIds: [paidHelper], responseMins: 30 }))
      .toHaveProperty('status',409)
    await invite(freeId,[volunteer])
    expect(await send(volunteer,claim(freeId,null))).toHaveProperty('status',200)

    const paidId = await postRequest('paid')
    const paidView = await snapshot(send(compRequester))
    const paidRecs = paidView.requests.find(item => item.id === paidId)!.recommendations
    expect(paidRecs.map(item => item.id).sort()).toEqual([bothHelper,paidHelper].sort())
    expect((await snapshot(send(volunteer))).discovery?.find(item => item.id === paidId)).toBeUndefined()

    const eitherId = await postRequest('either')
    const eitherView = await snapshot(send(compRequester))
    expect(eitherView.requests.find(item => item.id === eitherId)!.recommendations).toHaveLength(3)
  })

  it('validates fee rules on claims', async () => {
    const freeId = await postRequest('free')
    await invite(freeId,[volunteer])
    expect(await send(volunteer,claim(freeId,100))).toHaveProperty('status',400)

    const paidId = await postRequest('paid',300)
    await invite(paidId,[paidHelper])
    expect(await send(paidHelper,claim(paidId,null))).toHaveProperty('status',400)
    expect(await send(paidHelper,claim(paidId,0))).toHaveProperty('status',400)
    expect(await send(paidHelper,claim(paidId,301))).toHaveProperty('status',400)
    expect(await send(paidHelper,claim(paidId,250))).toHaveProperty('status',200)

    const eitherId = await postRequest('either')
    await invite(eitherId,[volunteer])
    expect(await send(volunteer,claim(eitherId,100))).toHaveProperty('status',400)
    expect(await send(volunteer,claim(eitherId,null))).toHaveProperty('status',200)
  })

  it('copies proposed fee to agreed on acceptance and locks it', async () => {
    const paidId = await postRequest('paid')
    await invite(paidId,[paidHelper])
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
    await invite(paidId,[paidHelper])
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
    await invite(paidId,[paidHelper])
    await snapshot(send(paidHelper,claim(paidId,180)))
    const firstClaim = (await claimerSnapshot(paidHelper,paidId))!.claim!.id
    const first = { helpRequestId: paidId, claimId: firstClaim }
    await snapshot(send(compRequester,{ ...first, type: 'acceptClaim' }))
    await snapshot(send(paidHelper,{ ...first, type: 'relayHelp', note: 'Could not solve it, try another angle.' }))
    expect(await send(paidHelper,claim(paidId,150))).toHaveProperty('status',403)
    await invite(paidId,[bothHelper])
    await snapshot(send(bothHelper,claim(paidId,160)))
    const second = (await claimerSnapshot(bothHelper,paidId))!.claim!
    expect(second.proposedFeeBdt).toBe(160)
    expect(second.agreedFeeBdt).toBeNull()
    await snapshot(send(compRequester,{ type: 'acceptClaim', helpRequestId: paidId, claimId: second.id }))
    const view = (await claimerSnapshot(bothHelper,paidId))!.claim!
    expect(view.agreedFeeBdt).toBe(160)
  })

  })

  describe('targeted invitations', () => {
  const stamp = uuid().slice(0,8)
  const topic = 'Invitations ' + stamp
  const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  const base = { topic, courseCode: null, meetingMode: 'online', availableFrom: time(5), availableUntil: time(90) }
  const invite = (helpRequestId: string, helperIds: unknown, responseMins: unknown = 30) =>
    ({ type: 'inviteHelpers', helpRequestId, helperIds, responseMins })
  const claim = (helpRequestId: string, proposedFeeBdt: number | null = null) =>
    ({ type: 'claimRequest', helpRequestId, proposedFeeBdt })
  const decline = (helpRequestId: string) => ({ type: 'declineInvitation', helpRequestId })
  const stored = async (helpRequestId: string) => (await db!.query<{ helper: string; status: string; answered: boolean }>(`
    select helper_id helper, status, responded_at is not null answered from loopswap.quick_help_invitations
    where help_request_id=$1 order by position`,[helpRequestId])).rows
  const shiftWindows = (helpRequestId: string, helper: string, backwardsMins: number) => db!.query(`
    update loopswap.quick_help_invitations
    set activate_after=activate_after - make_interval(mins => $3), respond_by=respond_by - make_interval(mins => $3)
    where help_request_id=$1 and helper_id=$2`,[helpRequestId,helper,backwardsMins])

  async function postRequest() {
    const helpRequestId = uuid()
    await snapshot(send(inviteRequester,{ type: 'createRequest', helpRequestId, request: { ...base, title: 'Invite me ' + stamp,
      description: 'Private invitation context', durationMins: 15, urgency: 'normal', compensation: 'either', maxBudgetBdt: 200 } }))
    return helpRequestId
  }
  async function seen(user: string, helpRequestId: string) {
    const data = await snapshot(send(user))
    return { request: data.requests.find(item => item.id === helpRequestId),
      listed: data.discovery?.find(item => item.id === helpRequestId) }
  }

  beforeAll(async () => {
    for (const [index, userId] of inviteUsers.entries()) {
      await db!.query('insert into auth.users(id,email) values ($1,$2)', [userId,userId + '@invite.example'])
      await db!.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3)',
        [userId,'campus','Invitation tester ' + index])
    }
    await snapshot(send(invitedOne,{ type: 'setAvailability', availability: { ...base, helpMode: 'volunteer', defaultRateBdt: null } }))
    await snapshot(send(invitedTwo,{ type: 'setAvailability', availability: { ...base, helpMode: 'both', defaultRateBdt: 150 } }))
    await snapshot(send(bystander,{ type: 'setAvailability', availability: { ...base, helpMode: 'volunteer', defaultRateBdt: null } }))
  })

  it('asks helpers one at a time in the chosen order and forwards on decline', async () => {
    const helpRequestId = await postRequest()
    const before = (await seen(inviteRequester,helpRequestId)).request!
    expect(before.recommendations.map(item => item.id).sort()).toEqual([invitedOne,invitedTwo,bystander].sort())
    expect(before.invitations).toEqual([])
    // Nothing is visible to anyone before the requester chooses.
    expect(await seen(invitedOne,helpRequestId)).toEqual({ request: undefined, listed: undefined })
    expect(await send(invitedOne,claim(helpRequestId))).toHaveProperty('status',403)

    expect(await send(bystander,invite(helpRequestId,[invitedOne]))).toHaveProperty('status',404)
    for (const helperIds of [[], 'all', ['not-a-uuid'], [invitedOne,invitedOne], Array.from({ length: 6 }, uuid)]) {
      expect(await send(inviteRequester,invite(helpRequestId,helperIds))).toHaveProperty('status',400)
    }
    expect(await send(inviteRequester,invite(helpRequestId,[invitedOne],45))).toHaveProperty('status',400)
    expect(await send(inviteRequester,invite(helpRequestId,[invitedOne,outsiderHelper]))).toHaveProperty('status',409)
    expect(await send(inviteRequester,invite(helpRequestId,[inviteRequester]))).toHaveProperty('status',409)
    expect(await stored(helpRequestId)).toEqual([])

    await snapshot(send(inviteRequester,invite(helpRequestId,[invitedOne,invitedTwo])))
    const sent = (await seen(inviteRequester,helpRequestId)).request!
    expect(sent.status).toBe('open')
    expect(sent.invitations).toEqual([
      expect.objectContaining({ helperId: invitedOne, position: 1, status: 'pending' }),
      expect.objectContaining({ helperId: invitedTwo, position: 2, status: 'queued' }),
    ])
    expect(Date.parse(sent.invitations[0].respondBy)).toBeGreaterThan(Date.now() + 25 * 60_000)
    expect(sent.recommendations.map(item => item.id)).toEqual([bystander])
    // A live queue blocks another batch.
    expect(await send(inviteRequester,invite(helpRequestId,[bystander]))).toHaveProperty('status',409)

    const helper = await seen(invitedOne,helpRequestId)
    expect(helper.request).toMatchObject({ canClaim: true, description: null, invitations: [], invitation: { status: 'pending' } })
    expect(helper.listed?.invitation?.status).toBe('pending')
    // The second helper is queued behind the first and cannot see or answer anything yet.
    for (const user of [invitedTwo,bystander]) {
      expect(await seen(user,helpRequestId)).toEqual({ request: undefined, listed: undefined })
      expect(await send(user,claim(helpRequestId))).toHaveProperty('status',403)
      expect(await send(user,decline(helpRequestId))).toHaveProperty('status',409)
    }

    await snapshot(send(invitedOne,decline(helpRequestId)))
    expect((await seen(inviteRequester,helpRequestId)).request!.invitations.map(item => item.status))
      .toEqual(['declined','pending'])
    expect(await seen(invitedOne,helpRequestId)).toEqual({ request: undefined, listed: undefined })
    expect(await send(invitedOne,claim(helpRequestId))).toHaveProperty('status',403)
    expect(await send(invitedOne,decline(helpRequestId))).toHaveProperty('status',409)
    // The decline forwarded the request to the next helper immediately.
    expect((await seen(invitedTwo,helpRequestId)).request).toMatchObject({ canClaim: true, invitation: { status: 'pending' } })
    expect(await send(invitedTwo,claim(helpRequestId,120))).toHaveProperty('status',200)
  })

  it('records the invitation lifecycle in the notification feed', async () => {
    const helpRequestId = await postRequest()
    await snapshot(send(inviteRequester,invite(helpRequestId,[invitedOne,invitedTwo])))
    // Only the active helper is told right away; the queued helper's row waits for its window.
    // Notifications are per-user across requests, so every assertion filters to this one.
    const feed = async (user: string) =>
      ((await snapshot(send(user))).notifications ?? []).filter((note: { helpRequestId: string }) => note.helpRequestId === helpRequestId)
    expect(await feed(invitedOne)).toEqual([expect.objectContaining({
      kind: 'invitation', read: false, title: expect.stringContaining('invited you to help') })])
    expect(await feed(invitedTwo)).toEqual([])
    // Opening the feed marks the row read without losing it.
    await snapshot(send(invitedOne,{ type: 'readNotifications' }))
    expect((await feed(invitedOne))[0]).toMatchObject({ read: true })

    await snapshot(send(invitedOne,decline(helpRequestId)))
    // The decline reaches the requester and the queue forwards: the second helper is now told.
    expect((await feed(inviteRequester))[0]).toMatchObject({ kind: 'declined', read: false,
      title: expect.stringContaining('declined your invitation') })
    expect((await feed(invitedTwo))[0]).toMatchObject({ kind: 'invitation', read: false })

    await snapshot(send(invitedTwo,claim(helpRequestId,120)))
    expect((await feed(inviteRequester))[0]).toMatchObject({ kind: 'accepted',
      title: expect.stringContaining('accepted your invitation') })
  })

  it('freezes the queue during review and resumes it when the requester passes', async () => {
    const helpRequestId = await postRequest()
    await snapshot(send(inviteRequester,invite(helpRequestId,[invitedTwo,invitedOne],15)))
    expect(await send(invitedTwo,claim(helpRequestId,250))).toHaveProperty('status',400)
    await snapshot(send(invitedTwo,claim(helpRequestId,120)))
    const claimed = (await seen(inviteRequester,helpRequestId)).request!
    expect(claimed).toMatchObject({ status: 'claimed', claim: { helperId: invitedTwo, status: 'pending', proposedFeeBdt: 120 } })
    expect(claimed.invitations.map(item => item.status)).toEqual(['accepted','queued'])
    expect(await send(inviteRequester,invite(helpRequestId,[bystander]))).toHaveProperty('status',409)

    // Even when the next helper's precomputed window starts during the review, the freeze holds.
    await shiftWindows(helpRequestId,invitedOne,10)
    expect(await send(invitedOne,claim(helpRequestId))).toHaveProperty('status',409)
    expect((await seen(inviteRequester,helpRequestId)).request!.invitations.map(item => item.status))
      .toEqual(['accepted','queued'])

    await snapshot(send(inviteRequester,{ type: 'declineClaim', helpRequestId, claimId: claimed.claim!.id }))
    const resumed = (await seen(inviteRequester,helpRequestId)).request!
    expect(resumed).toMatchObject({ status: 'open', claim: null })
    expect(resumed.invitations.map(item => item.status)).toEqual(['accepted','pending'])
    expect((await seen(invitedOne,helpRequestId)).request).toMatchObject({ canClaim: true })
    expect(await send(invitedOne,claim(helpRequestId))).toHaveProperty('status',200)
  })

  it('closes the remaining queue once the requester confirms a helper', async () => {
    const helpRequestId = await postRequest()
    await snapshot(send(inviteRequester,invite(helpRequestId,[invitedTwo,invitedOne],15)))
    await snapshot(send(invitedTwo,claim(helpRequestId,120)))
    const claimed = (await seen(inviteRequester,helpRequestId)).request!
    await snapshot(send(inviteRequester,{ type: 'acceptClaim', helpRequestId, claimId: claimed.claim!.id }))
    expect(await stored(helpRequestId)).toEqual([
      { helper: invitedTwo, status: 'accepted', answered: true }, { helper: invitedOne, status: 'cancelled', answered: true }])
    expect((await seen(inviteRequester,helpRequestId)).request).toMatchObject({ status: 'accepted', claim: { agreedFeeBdt: 120 } })
    expect(await seen(invitedOne,helpRequestId)).toEqual({ request: undefined, listed: undefined })
    expect(await send(invitedOne,decline(helpRequestId))).toHaveProperty('status',409)
  })

  it('expires unanswered windows in order without writes and invites a fresh batch after exhaustion', async () => {
    const helpRequestId = await postRequest()
    await snapshot(send(inviteRequester,invite(helpRequestId,[invitedOne,invitedTwo],15)))
    expect((await seen(bystander,helpRequestId)).listed).toBeUndefined()
    // Move every window sixteen minutes back: the first lapses and the second becomes active.
    for (const helper of [invitedOne,invitedTwo]) await shiftWindows(helpRequestId,helper,16)

    expect((await seen(inviteRequester,helpRequestId)).request!.invitations.map(item => item.status)).toEqual(['expired','pending'])
    // Reads never write: the stored rows stay pending even though their state is derived.
    expect((await stored(helpRequestId)).map(row => row.status)).toEqual(['pending','pending'])
    expect((await seen(invitedOne,helpRequestId))).toEqual({ request: undefined, listed: undefined })
    expect(await send(invitedOne,decline(helpRequestId))).toHaveProperty('status',409)
    expect((await seen(invitedTwo,helpRequestId)).request).toMatchObject({ canClaim: true })

    // Let the second window lapse as well: the queue is exhausted and the request reaches nobody.
    await shiftWindows(helpRequestId,invitedTwo,20)
    expect((await seen(inviteRequester,helpRequestId)).request!.invitations.map(item => item.status)).toEqual(['expired','expired'])
    expect((await seen(invitedTwo,helpRequestId))).toEqual({ request: undefined, listed: undefined })
    expect(await send(invitedTwo,claim(helpRequestId,100))).toHaveProperty('status',403)

    // The requester can send a fresh batch, and an expired helper can be invited again.
    await snapshot(send(inviteRequester,invite(helpRequestId,[bystander,invitedOne])))
    const resent = (await seen(inviteRequester,helpRequestId)).request!
    // One row per helper: the re-invitation updates invitedOne's row in place at the back of the queue.
    expect(resent.invitations.map(item => [item.helperId,item.status])).toEqual([
      [invitedTwo,'expired'],[bystander,'pending'],[invitedOne,'queued']])
    expect((await seen(bystander,helpRequestId)).request).toMatchObject({ canClaim: true })

    await snapshot(send(inviteRequester,{ type: 'cancelRequest', helpRequestId }))
    expect((await stored(helpRequestId)).filter(row => row.status === 'cancelled')).toHaveLength(2)
  })

  it('does not resurrect honestly expired rows when the queue resumes', async () => {
    const helpRequestId = await postRequest()
    await snapshot(send(inviteRequester,invite(helpRequestId,[invitedOne,invitedTwo,bystander],15)))
    // The first helper lapses before anyone claims; the second becomes active and answers.
    await shiftWindows(helpRequestId,invitedOne,20)
    await shiftWindows(helpRequestId,invitedTwo,20)
    await snapshot(send(invitedTwo,claim(helpRequestId,100)))
    const claimed = (await seen(inviteRequester,helpRequestId)).request!

    await snapshot(send(inviteRequester,{ type: 'declineClaim', helpRequestId, claimId: claimed.claim!.id }))
    const resumed = (await seen(inviteRequester,helpRequestId)).request!
    // The first helper honestly expired before the claim, so only the third helper re-chains.
    expect(resumed.invitations.map(item => [item.helperId,item.status])).toEqual([
      [invitedOne,'expired'],[invitedTwo,'accepted'],[bystander,'pending']])
    expect(await send(invitedOne,claim(helpRequestId))).toHaveProperty('status',403)
    expect((await seen(bystander,helpRequestId)).request).toMatchObject({ canClaim: true })
    expect(await send(bystander,claim(helpRequestId))).toHaveProperty('status',200)
  })

  it('keeps invitations behind the restricted API role', async () => {
    const { rows: [access] } = await db!.query(`
      select c.relrowsecurity rls, has_table_privilege('anon',c.oid,'select,insert,update,delete') guest,
        has_table_privilege('authenticated',c.oid,'select,insert,update,delete') browser,
        has_table_privilege('loopswap_api',c.oid,'delete') removable,
        has_column_privilege('loopswap_api',c.oid,'helper_id','update') retargetable,
        has_column_privilege('loopswap_api',c.oid,'status','update') answerable
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='loopswap' and c.relname='quick_help_invitations'`)
    expect(access).toEqual({ rls: true, guest: false, browser: false, removable: false, retargetable: false, answerable: true })
  })

  describe('community offers', () => {
  const communityTopic = 'Community ' + uuid().slice(0,8)
  const postCommunity = async (compensation: 'free' | 'paid' | 'either', maxBudgetBdt: number | null, minutes = 90) => {
    const helpRequestId = uuid()
    await snapshot(send(inviteRequester,{ type: 'createRequest', helpRequestId, request: {
      topic: communityTopic, courseCode: null, meetingMode: 'online',
      availableFrom: new Date(Date.now() + 5 * 60_000).toISOString(),
      availableUntil: new Date(Date.now() + minutes * 60_000).toISOString(),
      title: 'Community request', description: 'Community context', durationMins: 15, urgency: 'normal',
      compensation, maxBudgetBdt } }))
    return helpRequestId
  }
  const offer = (helpRequestId: string, proposedFeeBdt: number | null = null) =>
    ({ type: 'offerHelp', helpRequestId, proposedFeeBdt })
  const seenCommunity = async (user: string, helpRequestId: string) => {
    const data = await snapshot(send(user))
    return { request: data.requests.find((item: { id: string }) => item.id === helpRequestId),
      listed: data.discovery?.find((item: { id: string }) => item.id === helpRequestId) }
  }

  it('falls back to open offers when no registered helper matches, and one acceptance closes the rest', async () => {
    const helpRequestId = await postCommunity('either', 200)
    // Nobody registered this topic, so the request is public: every student sees it with canOffer.
    for (const user of [invitedOne, invitedTwo, bystander]) {
      const view = await seenCommunity(user, helpRequestId)
      expect(view.listed).toMatchObject({ canOffer: true })
    }
    // The requester never sees their own request in discovery.
    expect((await seenCommunity(inviteRequester, helpRequestId)).listed).toBeUndefined()

    expect(await send(invitedOne, offer(helpRequestId))).toHaveProperty('status', 200)
    // Duplicate offers are blocked.
    expect(await send(invitedOne, offer(helpRequestId))).toHaveProperty('status', 409)
    await snapshot(send(invitedTwo, offer(helpRequestId, 120)))
    await snapshot(send(bystander, offer(helpRequestId)))

    // The requester reviews all three offers with profiles, and got notified.
    const review = (await seenCommunity(inviteRequester, helpRequestId)).request!
    expect(review.offers).toHaveLength(3)
    expect(review.offers!.map((item: { status: string }) => item.status)).toEqual(['pending','pending','pending'])
    expect(review.offers!.find((item: { studentId: string }) => item.studentId === invitedTwo)).toMatchObject({
      proposedFeeBdt: 120, studentName: expect.any(String) })
    const requesterNotes = (await snapshot(send(inviteRequester))).notifications!
    expect(requesterNotes.filter((note: { helpRequestId: string; kind: string }) =>
      note.helpRequestId === helpRequestId && note.kind === 'offer')).toHaveLength(3)

    // The offerer sees their own pending offer while it waits.
    expect((await seenCommunity(invitedTwo, helpRequestId)).listed).toMatchObject({
      canOffer: false, myOffer: { status: 'pending', proposedFeeBdt: 120 } })

    // Rejecting one offer does not disturb the others, and rejected students cannot re-offer.
    await snapshot(send(inviteRequester, { type: 'rejectOffer', helpRequestId, studentId: invitedOne }))
    expect(await send(invitedOne, offer(helpRequestId))).toHaveProperty('status', 409)

    // Accepting assigns the helper directly: accepted claim with the offered fee, session,
    // and every other pending offer cancelled.
    await snapshot(send(inviteRequester, { type: 'acceptOffer', helpRequestId, studentId: invitedTwo }))
    const accepted = (await seenCommunity(inviteRequester, helpRequestId)).request!
    expect(accepted).toMatchObject({ status: 'accepted', claim: { helperId: invitedTwo, status: 'accepted', agreedFeeBdt: 120 } })
    expect(accepted.session).toMatchObject({ status: 'awaiting_meetup' })
    expect(accepted.offers!.map((item: { status: string }) => item.status).sort()).toEqual(['accepted','cancelled','rejected'])
    // The accepted student is notified and sees the session; nobody can offer anymore.
    expect((await snapshot(send(invitedTwo))).notifications!.find((note: { helpRequestId: string }) =>
      note.helpRequestId === helpRequestId)).toMatchObject({ kind: 'offer_accepted' })
    expect((await seenCommunity(invitedTwo, helpRequestId)).request).toMatchObject({ status: 'accepted' })
    expect(await send(bystander, offer(helpRequestId))).toHaveProperty('status', 409)
  })

  it('stays private while invitable candidates exist', async () => {
    // outsiderHelper registers the private topic, so the request has a real candidate and
    // must NOT go public — nobody can see it or offer on it.
    const privateTopic = 'Private ' + uuid().slice(0,8)
    await snapshot(send(outsiderHelper,{ type: 'setAvailability', availability: {
      topic: privateTopic, courseCode: null, meetingMode: 'online',
      availableFrom: new Date(Date.now() + 5 * 60_000).toISOString(),
      availableUntil: new Date(Date.now() + 90 * 60_000).toISOString(),
      helpMode: 'volunteer', defaultRateBdt: null } }))
    const helpRequestId = uuid()
    await snapshot(send(inviteRequester,{ type: 'createRequest', helpRequestId, request: {
      topic: privateTopic, courseCode: null, meetingMode: 'online',
      availableFrom: new Date(Date.now() + 5 * 60_000).toISOString(),
      availableUntil: new Date(Date.now() + 90 * 60_000).toISOString(),
      title: 'Private request', description: 'Private context', durationMins: 15, urgency: 'normal',
      compensation: 'either', maxBudgetBdt: 200 } }))
    for (const user of [invitedTwo, bystander]) {
      expect(await seenCommunity(user, helpRequestId)).toEqual({ request: undefined, listed: undefined })
      expect(await send(user, offer(helpRequestId))).toHaveProperty('status', 409)
    }
  })

  it('validates offer fees against the compensation rules and budget', async () => {
    const freeRequest = await postCommunity('free', null)
    expect(await send(invitedOne, offer(freeRequest, 100))).toHaveProperty('status', 400)
    expect(await send(invitedOne, offer(freeRequest))).toHaveProperty('status', 200)

    const paidRequest = await postCommunity('paid', null)
    expect(await send(invitedTwo, offer(paidRequest))).toHaveProperty('status', 400)
    expect(await send(invitedTwo, offer(paidRequest, 150))).toHaveProperty('status', 200)

    const budgetRequest = await postCommunity('either', 100)
    expect(await send(bystander, offer(budgetRequest, 150))).toHaveProperty('status', 400)
    expect(await send(bystander, offer(budgetRequest, 100))).toHaveProperty('status', 200)
  })
  })

  })
})

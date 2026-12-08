import { expect, it } from 'vitest'
import { changeDemoQuickHelp, readDemoQuickHelp, seedQuickHelp, type DemoPersona } from './demoQuickHelp'
import type { QuickHelpCommand } from './quickHelpContract'

it('shares a guest handoff only after acceptance and keeps old chats with their participants', () => {
  const now = Date.parse('2026-12-06T12:00:00Z')
  let state = seedQuickHelp(now)
  const helpRequestId = state.requests[0].id
  const read = (actor: DemoPersona) => readDemoQuickHelp(state,actor,now).requests[0]
  function act(actor: DemoPersona, command: QuickHelpCommand) {
    state = changeDemoQuickHelp(state,actor,command,now)
  }

  expect(read('Khaled').recommendations.map(helper => helper.name)).toEqual(['Rafi','Nusrat'])
  // Nothing is claimable until the requester invites someone.
  expect(() => act('Rafi',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })).toThrow()
  act('Khaled',{ type:'inviteHelpers',helpRequestId,helperIds:['Rafi'],responseMins:30 })
  act('Rafi',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })
  const first = { helpRequestId,claimId:read('Rafi').claim!.id }
  expect(read('Rafi').description).toBeNull()
  expect(() => act('Nusrat',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })).toThrow()
  act('Khaled',{ type:'acceptClaim',...first })
  act('Rafi',{ type:'sendMessage',...first,text:'Chat from the first session' })
  expect(() => act('Khaled',{ type:'relayHelp',...first,note:'Non-helper handoff' })).toThrow()
  expect(() => act('Rafi',{ type:'relayHelp',...first,note:'   ' })).toThrow()
  act('Rafi',{ type:'relayHelp',...first,note:'Check the event listener on the new button.' })
  expect(read('Rafi').canClaim).toBe(false)
  expect(read('Rafi').pastSessions[0].session.messages[0].text).toBe('Chat from the first session')

  act('Khaled',{ type:'inviteHelpers',helpRequestId,helperIds:['Nusrat'],responseMins:30 })
  act('Nusrat',{ type:'claimRequest',helpRequestId,proposedFeeBdt:null })
  const second = { helpRequestId,claimId:read('Nusrat').claim!.id }
  expect(read('Nusrat').handoffNote).toBeNull()
  act('Khaled',{ type:'acceptClaim',...second })
  expect(read('Nusrat').handoffNote).toBe('Check the event listener on the new button.')
  expect(read('Nusrat').session?.messages).toEqual([])
  expect(read('Nusrat').pastSessions).toEqual([])
  expect(read('Tanvir')).toBeUndefined()
})

function invitationDemo() {
  const now = Date.parse('2026-12-06T12:00:00Z')
  let state = seedQuickHelp(now)
  const helpRequestId = state.requests[0].id
  const view = (actor: DemoPersona, at = now) => readDemoQuickHelp(state,actor,at)
  const read = (actor: DemoPersona, at = now) => view(actor,at).requests.find(request => request.id === helpRequestId)
  const act = (actor: DemoPersona, command: QuickHelpCommand, at = now) => { state = changeDemoQuickHelp(state,actor,command,at) }
  const invite = (helperIds: string[], responseMins: 15 | 30 | 60 = 30) =>
    act('Khaled',{ type:'inviteHelpers',helpRequestId,helperIds,responseMins })
  const claim = { type:'claimRequest',helpRequestId,proposedFeeBdt:null } as const
  return { now, helpRequestId, view, read, act, invite, claim }
}

it('asks one helper at a time and forwards automatically when they decline', () => {
  const { helpRequestId, view, read, act, invite, claim } = invitationDemo()
  invite(['Rafi','Nusrat'])
  expect(read('Khaled')!.invitations).toMatchObject([{ helperName:'Rafi',position:1,status:'pending' },
    { helperName:'Nusrat',position:2,status:'queued' }])
  expect(read('Khaled')!.recommendations).toEqual([])
  expect(read('Rafi')).toMatchObject({ canClaim:true,description:null,invitation:{ status:'pending' },invitations:[] })
  expect(view('Rafi').discovery[0].invitation?.status).toBe('pending')
  // The second helper is queued behind the first and cannot see or answer anything yet.
  expect(read('Nusrat')).toBeUndefined()
  expect(view('Nusrat').discovery).toEqual([])
  expect(() => act('Nusrat',claim)).toThrow()
  expect(() => act('Nusrat',{ type:'declineInvitation',helpRequestId })).toThrow()
  // A live queue blocks another batch.
  expect(() => invite(['Tanvir'])).toThrow()

  act('Rafi',{ type:'declineInvitation',helpRequestId })
  expect(read('Khaled')!.invitations).toMatchObject([{ status:'declined' },{ status:'pending' }])
  expect(read('Rafi')).toBeUndefined()
  expect(() => act('Rafi',claim)).toThrow()
  expect(() => act('Rafi',{ type:'declineInvitation',helpRequestId })).toThrow()
  expect(read('Nusrat')!.canClaim).toBe(true)
  act('Nusrat',claim)
  expect(read('Khaled')!.claim?.helperName).toBe('Nusrat')
})

it('freezes the queue while the requester reviews and resumes it when they pass', () => {
  const { helpRequestId, read, act, invite, claim } = invitationDemo()
  invite(['Rafi','Nusrat'])
  act('Rafi',claim)
  expect(read('Khaled')).toMatchObject({ status:'claimed',claim:{ helperName:'Rafi' } })
  expect(read('Khaled')!.invitations.map(item => item.status)).toEqual(['accepted','queued'])
  expect(() => act('Nusrat',claim)).toThrow()
  expect(() => invite(['Tanvir'])).toThrow()

  // The requester passes: the queue resumes with the next helper active.
  act('Khaled',{ type:'declineClaim',helpRequestId,claimId:read('Khaled')!.claim!.id })
  expect(read('Khaled')!.invitations.map(item => item.status)).toEqual(['accepted','pending'])
  expect(read('Nusrat')!.canClaim).toBe(true)
  act('Nusrat',claim)
  act('Khaled',{ type:'acceptClaim',helpRequestId,claimId:read('Khaled')!.claim!.id })
  expect(read('Khaled')).toMatchObject({ status:'accepted',claim:{ helperName:'Nusrat' } })
  expect(read('Rafi')).toBeUndefined()
})

it('closes the remaining queue once the requester confirms a helper', () => {
  const { helpRequestId, read, act, invite, claim } = invitationDemo()
  invite(['Rafi','Nusrat'])
  act('Rafi',claim)
  act('Khaled',{ type:'acceptClaim',helpRequestId,claimId:read('Khaled')!.claim!.id })
  expect(read('Khaled')!.invitations.map(item => item.status)).toEqual(['accepted','cancelled'])
  expect(read('Nusrat')).toBeUndefined()
})

it('expires unanswered guest invitations in order and validates who can be invited', () => {
  const { now, helpRequestId, read, act, invite, claim } = invitationDemo()
  expect(() => act('Rafi',{ type:'inviteHelpers',helpRequestId,helperIds:['Nusrat'],responseMins:30 })).toThrow()
  expect(() => invite(['Tanvir'])).toThrow()
  expect(() => invite(['Rafi','Rafi'])).toThrow()
  expect(() => invite([])).toThrow()
  invite(['Rafi','Nusrat'],15)
  expect(() => invite(['Rafi'])).toThrow()

  // Inside the first window only Rafi is active; once it lapses Nusrat's turn starts.
  const duringFirst = now + 10 * 60_000
  expect(read('Nusrat',duringFirst)).toBeUndefined()
  const duringSecond = now + 16 * 60_000
  expect(read('Khaled',duringSecond)!.invitations.map(item => item.status)).toEqual(['expired','pending'])
  expect(read('Rafi',duringSecond)).toBeUndefined()
  expect(() => act('Rafi',{ type:'declineInvitation',helpRequestId },duringSecond)).toThrow()
  expect(read('Nusrat',duringSecond)!.canClaim).toBe(true)

  // Once the whole queue lapses the request reaches nobody until the requester acts again.
  const afterAll = now + 31 * 60_000
  expect(read('Khaled',afterAll)!.invitations.map(item => item.status)).toEqual(['expired','expired'])
  expect(read('Nusrat',afterAll)).toBeUndefined()
  expect(() => act('Nusrat',claim,afterAll)).toThrow()
  act('Khaled',{ type:'cancelRequest',helpRequestId },afterAll)
  expect(read('Khaled',afterAll)).toMatchObject({ status:'cancelled',invitations:[{ status:'expired' },{ status:'expired' }] })  })

  it('records the invitation lifecycle in the guest notification feed', () => {
    const now = Date.now()
    let state = seedQuickHelp(now)
    const requestId = state.requests[0].id
    state = changeDemoQuickHelp(state,'Khaled',{ type: 'inviteHelpers', helpRequestId: requestId,
      helperIds: ['Rafi','Nusrat'], responseMins: 30 },now)
    // Only Rafi is active; Nusrat's notification waits for her window.
    expect(readDemoQuickHelp(state,'Rafi',now).notifications).toEqual([expect.objectContaining({
      kind: 'invitation', read: false, title: 'Khaled invited you to help' })])
    expect(readDemoQuickHelp(state,'Nusrat',now).notifications).toEqual([])
    // Reading the feed marks rows read without losing them.
    state = changeDemoQuickHelp(state,'Rafi',{ type: 'readNotifications' },now)
    expect(readDemoQuickHelp(state,'Rafi',now).notifications![0]).toMatchObject({ read: true })

    state = changeDemoQuickHelp(state,'Rafi',{ type: 'declineInvitation', helpRequestId: requestId },now)
    expect(readDemoQuickHelp(state,'Khaled',now).notifications![0]).toMatchObject({
      kind: 'declined', title: 'Rafi declined your invitation', read: false })
    // The decline forwards immediately, so Nusrat is now told.
    expect(readDemoQuickHelp(state,'Nusrat',now).notifications![0]).toMatchObject({ kind: 'invitation' })

    state = changeDemoQuickHelp(state,'Nusrat',{ type: 'claimRequest', helpRequestId: requestId, proposedFeeBdt: null },now)
    expect(readDemoQuickHelp(state,'Khaled',now).notifications![0]).toMatchObject({
      kind: 'accepted', title: 'Nusrat accepted your invitation' })
  })

  it('never delivers invitations cancelled before their window', () => {
    const now = Date.now()
    let state = seedQuickHelp(now)
    const requestId = state.requests[0].id
    state = changeDemoQuickHelp(state,'Khaled',{ type: 'inviteHelpers', helpRequestId: requestId,
      helperIds: ['Rafi','Nusrat'], responseMins: 30 },now)
    state = changeDemoQuickHelp(state,'Khaled',{ type: 'cancelRequest', helpRequestId: requestId },now)
    // Rafi was told honestly (his window was active); Nusrat's undelivered row is gone.
    expect(readDemoQuickHelp(state,'Rafi',now).notifications).toHaveLength(1)
    expect(readDemoQuickHelp(state,'Nusrat',now).notifications ?? []).toEqual([])
  })

it('falls back to community offers when no registered helper matches', () => {
  const now = Date.now()
  let state = seedQuickHelp(now)
  const helpRequestId = 'cccccccc-0000-4000-8000-000000000001'
  const draft = { title: 'Assembly help', description: 'Need help with assembly', topic: 'assembly', courseCode: null,
    urgency: 'normal' as const, durationMins: 15 as const, meetingMode: 'online' as const,
    availableFrom: new Date(now + 5 * 60_000).toISOString(), availableUntil: new Date(now + 90 * 60_000).toISOString(),
    compensation: 'either' as const, maxBudgetBdt: 200, helpMode: 'volunteer' as const, defaultRateBdt: null }
  state = changeDemoQuickHelp(state,'Khaled',{ type: 'createRequest', helpRequestId, request: draft },now)

  // Nobody registered assembly: the request is public, and students can offer but not claim.
  expect(readDemoQuickHelp(state,'Tanvir',now).discovery[0]).toMatchObject({ id: helpRequestId, canOffer: true })
  expect(() => changeDemoQuickHelp(state,'Tanvir',{ type: 'claimRequest', helpRequestId, proposedFeeBdt: null },now)).toThrow()

  state = changeDemoQuickHelp(state,'Tanvir',{ type: 'offerHelp', helpRequestId, proposedFeeBdt: null },now)
  expect(() => changeDemoQuickHelp(state,'Tanvir',{ type: 'offerHelp', helpRequestId, proposedFeeBdt: null },now)).toThrow()
  state = changeDemoQuickHelp(state,'Nusrat',{ type: 'offerHelp', helpRequestId, proposedFeeBdt: 120 },now)

  // The requester reviews both offers and was notified about each.
  const review = readDemoQuickHelp(state,'Khaled',now).requests.find(item => item.id === helpRequestId)!
  expect(review.offers).toHaveLength(2)
  expect(readDemoQuickHelp(state,'Khaled',now).notifications!.filter(note => note.kind === 'offer')).toHaveLength(2)
  // The offerer sees their own pending offer.
  expect(readDemoQuickHelp(state,'Tanvir',now).discovery[0]).toMatchObject({
    canOffer: false, myOffer: { status: 'pending', proposedFeeBdt: null } })

  state = changeDemoQuickHelp(state,'Khaled',{ type: 'rejectOffer', helpRequestId, studentId: 'Tanvir' },now)
  state = changeDemoQuickHelp(state,'Khaled',{ type: 'acceptOffer', helpRequestId, studentId: 'Nusrat' },now)
  const accepted = readDemoQuickHelp(state,'Khaled',now).requests.find(item => item.id === helpRequestId)!
  expect(accepted).toMatchObject({ status: 'accepted', claim: { helperName: 'Nusrat', status: 'accepted', agreedFeeBdt: 120 } })
  expect(accepted.offers!.map(item => item.status).sort()).toEqual(['accepted','rejected'])
  expect(readDemoQuickHelp(state,'Nusrat',now).notifications![0]).toMatchObject({ kind: 'offer_accepted' })
  expect(() => changeDemoQuickHelp(state,'Tanvir',{ type: 'offerHelp', helpRequestId, proposedFeeBdt: null },now)).toThrow()
})

it('keeps community offers closed while registered candidates exist', () => {
  const now = Date.now()
  const state = seedQuickHelp(now)
  // The seeded javascript request has fitting helpers, so it never goes public.
  const helpRequestId = state.requests[0].id
  expect(readDemoQuickHelp(state,'Tanvir',now).discovery ?? []).toEqual([])
  expect(() => changeDemoQuickHelp(state,'Tanvir',{ type: 'offerHelp', helpRequestId, proposedFeeBdt: null },now)).toThrow()
})

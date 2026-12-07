import type { QuickHelpAvailability, QuickHelpCommand, QuickHelpDraft, QuickHelpEvent, QuickHelpPastSession,
  QuickHelpRequestView, QuickHelpSession, QuickHelpSessionCommand } from './quickHelpContract.js'
import { quickHelpSummary, type QuickHelpSummary } from './quickHelpContract.js'
import { quickHelpCommand } from './quickHelpInput.js'
import { quickHelpStep } from './quickHelpRules.js'
import { personas, updateMeetup, uuid } from './skillExchange.js'

export type DemoPersona = typeof personas[number]
type DemoClaim = NonNullable<QuickHelpRequestView['claim']> & { helperName: DemoPersona; claimedAt: string }
type DemoRequest = QuickHelpDraft & {
  id: string; requesterName: DemoPersona; cancelled: boolean; claim: DemoClaim | null
  handoffNote: string | null; session: QuickHelpSession | null; pastSessions: QuickHelpPastSession[]
}
export type DemoQuickHelpState = { requests: DemoRequest[]; availability: Partial<Record<DemoPersona, QuickHelpAvailability[]>> }

const minute = 60_000
const sameCapability = (a: QuickHelpAvailability,b: QuickHelpAvailability) => a.topic === b.topic && a.meetingMode === b.meetingMode
const iso = (time: number) => new Date(time).toISOString()
const event = (type: QuickHelpEvent, time: number, note: string | null = null) => ({ id: uuid(), type, at: iso(time), note })

function create(id: string, requesterName: DemoPersona, request: QuickHelpDraft): DemoRequest {
  return { ...request, id, requesterName, cancelled: false, claim: null, handoffNote: null, session: null, pastSessions: [] }
}

export function seedQuickHelp(now = Date.now()): DemoQuickHelpState {
  const availability: QuickHelpAvailability = { topic: 'javascript', courseCode: 'CSE101', meetingMode: 'online',
    availableFrom: iso(Math.floor(now / minute) * minute), availableUntil: iso(now + 7 * 24 * 60 * minute),
    helpMode: 'volunteer', defaultRateBdt: null }
  const request: QuickHelpDraft = { ...availability, title: 'Why doesn’t my JavaScript click event fire?',
    description: 'The button renders, but its click handler never runs. I checked the selector and the browser console.',
    urgency: 'normal', durationMins: 15, compensation: 'either', maxBudgetBdt: 200 }
  return { requests: [create('00000000-0000-4000-8000-000000000001','Khaled',request)],
    availability: { Rafi: [availability], Nusrat: [{ ...availability, courseCode: null, helpMode: 'both', defaultRateBdt: 150 }] } }
}

function compensationFits(helpMode: QuickHelpAvailability['helpMode'], compensation: QuickHelpDraft['compensation']) {
  if (compensation === 'free') return helpMode === 'volunteer' || helpMode === 'both'
  if (compensation === 'paid') return helpMode === 'paid' || helpMode === 'both'
  return true
}

function sharedWindow(state: DemoQuickHelpState, request: DemoRequest, helper: DemoPersona, now: number) {
  const offered = state.availability[helper]?.find(capability =>
    sameCapability(capability,request) && compensationFits(capability.helpMode,request.compensation))
  if (!offered) return null
  const start = Math.max(Date.parse(request.availableFrom),Date.parse(offered.availableFrom))
  const end = Math.min(Date.parse(request.availableUntil),Date.parse(offered.availableUntil))
  if (end - Math.max(now,start) < request.durationMins * minute) return null
  return { availableFrom: iso(start), availableUntil: iso(end) }
}

function canClaim(state: DemoQuickHelpState, request: DemoRequest, actor: DemoPersona, now: number) {
  return !request.cancelled && !request.claim && actor !== request.requesterName &&
    !request.pastSessions.some(past => past.helperName === actor && past.session.status === 'relayed') &&
    !!sharedWindow(state,request,actor,now)
}

export function readDemoQuickHelp(state: DemoQuickHelpState, actor: DemoPersona, now = Date.now()) {
  const requests: QuickHelpRequestView[] = []
  const discovery: QuickHelpSummary[] = []
  for (const request of state.requests) {
    const own = request.requesterName === actor
    const helping = request.claim?.helperId === actor
    const accepted = request.claim?.status === 'accepted'
    const visibleSessions = request.pastSessions.filter(past => own || past.helperName === actor)
    const claimable = canClaim(state,request,actor,now)
    const { cancelled, claim, session, description, handoffNote, pastSessions: _pastSessions, ...preview } = request
    const expired = Date.parse(request.availableUntil) - Math.max(now,Date.parse(request.availableFrom)) < request.durationMins * minute
    const status = cancelled ? 'cancelled' : session?.status === 'resolved' ? 'resolved' : accepted ? 'accepted'
      : expired ? 'expired' : claim ? 'claimed' : 'open'
    if (!own && status === 'open') discovery.push(quickHelpSummary({ ...preview, canClaim: claimable }))
    if (!own && !helping && !claimable && !visibleSessions.length) continue
    const recommendations = own && status === 'open' ? personas.flatMap(name => {
      if (!canClaim(state,request,name,now)) return []
      const capability = state.availability[name]?.find(item => sameCapability(item,request))
      const reasons = ['Declared topic match','Availability fits the session',`Available ${request.meetingMode === 'online' ? 'online' : 'on campus'}`]
      const sameCourse = !!request.courseCode && request.courseCode === capability?.courseCode
      if (sameCourse) reasons.push('Same course')
      const window = sharedWindow(state,request,name,now)!
      const overlap = Date.parse(window.availableUntil) - Math.max(now,Date.parse(window.availableFrom))
      return [{ id: name, name, reasons, sameCourse, overlap, helpMode: capability?.helpMode ?? 'volunteer' as const,
        defaultRateBdt: capability?.defaultRateBdt ?? null, semantic: false, explanation: null, tier: 'best' as const }]
    }).sort((a,b) => Number(b.sameCourse)-Number(a.sameCourse) || b.overlap-a.overlap || a.name.localeCompare(b.name)) : []
    requests.push({ ...preview, requesterId: request.requesterName, status, canClaim: claimable, relayed: !!handoffNote,
      description: own || (helping && accepted) ? description : null,
      handoffNote: own || (helping && accepted) ? handoffNote : null,
      claim: own || helping ? claim : null, pastSessions: visibleSessions, recommendations,
      session: (own || helping) && session && claim ? { ...session, sharedWindow: sharedWindow(state,request,claim.helperName,now) } : null })
  }
  return { requests, discovery, availability: (state.availability[actor] ?? []).filter(item => Date.parse(item.availableUntil) > now) }
}

function updateSession(state: DemoQuickHelpState, request: DemoRequest, actor: DemoPersona,
  command: QuickHelpSessionCommand, now: number): DemoRequest {
  const { claim, session } = request
  const own = actor === request.requesterName
  if (!session || !claim || claim.id !== command.claimId || claim.status !== 'accepted' || (!own && claim.helperId !== actor)) {
    throw new Error('Help session was not found.')
  }
  if (session.status === 'resolved') throw new Error('This help session is resolved.')
  const record = (status: QuickHelpSession['status'], what: QuickHelpEvent, note?: string): QuickHelpSession =>
    ({ ...session, status, history: [...session.history,event(what,now,note)] })
  if (command.type === 'proposeFeeRevision' || command.type === 'confirmFeeRevision' || command.type === 'declineFeeRevision') {
    if (claim.agreedFeeBdt === null) throw new Error('This is a free help session with no fee to revise.')
    if (command.type === 'proposeFeeRevision') {
      if (claim.feeRevisionBdt !== null && claim.feeRevisionBy !== actor) throw new Error('A fee revision is already waiting for your confirmation.')
      if (command.feeBdt === claim.agreedFeeBdt) throw new Error('That is already the agreed fee.')
      return { ...request, claim: { ...claim, feeRevisionBdt: command.feeBdt, feeRevisionBy: actor },
        session: { ...session, history: [...session.history,event('fee_revision_proposed',now,String(command.feeBdt))] } }
    }
    if (claim.feeRevisionBdt === null || !claim.feeRevisionBy) throw new Error('There is no fee revision to answer.')
    if (claim.feeRevisionBy === actor) throw new Error('The other participant answers your fee proposal.')
    if (command.type === 'confirmFeeRevision') {
      return { ...request, claim: { ...claim, agreedFeeBdt: claim.feeRevisionBdt, feeAgreedAt: iso(now), feeRevisionBdt: null, feeRevisionBy: null },
        session: { ...session, history: [...session.history,event('fee_revision_confirmed',now,String(claim.feeRevisionBdt))] } }
    }
    return { ...request, claim: { ...claim, feeRevisionBdt: null, feeRevisionBy: null },
      session: { ...session, history: [...session.history,event('fee_revision_declined',now,String(claim.feeRevisionBdt))] } }
  }
  if (command.type === 'relayHelp') {
    if (own) throw new Error('Only the assigned helper can relay this request.')
    return { ...request, claim: null, session: null, handoffNote: command.note,
      pastSessions: [{ claimId: claim.id, helperName: claim.helperName, session: record('relayed','relayed',command.note) },...request.pastSessions] }
  }
  if (command.type === 'sendMessage') {
    const message = { id: uuid(), userId: actor, text: command.text, sentAt: iso(now) }
    return { ...request, session: { ...session, messages: [...session.messages,message] } }
  }
  if (command.type === 'proposeMeetup' || command.type === 'confirmMeetup') {
    const confirming = command.type === 'confirmMeetup'
    const meetup = confirming ? session.meetup : updateMeetup(command.meetup,actor,now)
    if (!meetup || (confirming && meetup.id !== command.meetupId)) throw new Error('The meetup has changed. Check the latest proposal.')
    if (confirming && meetup.confirmedUserIds.includes(actor)) return request
    if (session.status !== 'awaiting_meetup' && (confirming || session.status !== 'scheduled')) {
      throw new Error('This meetup can no longer be changed.')
    }
    const window = sharedWindow(state,request,claim.helperName,now)
    const start = Date.parse(meetup.startsAt)
    const end = start + request.durationMins * minute
    if ((meetup.place === 'Online') !== (request.meetingMode === 'online')) throw new Error('Choose a location that matches the meeting mode.')
    if (!window || start <= now || start < Date.parse(window.availableFrom) || end > Date.parse(window.availableUntil)) {
      throw new Error('Choose a future time that fits both students’ availability.')
    }
    const participants = [request.requesterName,claim.helperName]
    if (state.requests.some(other => other.id !== request.id && other.claim && other.session?.meetup &&
      ['scheduled','in_progress','help_provided'].includes(other.session.status) &&
      (participants.includes(other.requesterName) || participants.includes(other.claim.helperName)) &&
      Date.parse(other.session.meetup.startsAt) < end && Date.parse(other.session.meetup.startsAt) + other.durationMins * minute > start)) {
      throw new Error('One of the students already has a Quick Help session at that time.')
    }
    const next = confirming ? { ...meetup, confirmedUserIds: [...meetup.confirmedUserIds,actor] } : meetup
    return { ...request, session: { ...record(confirming ? 'scheduled' : 'awaiting_meetup',confirming ? 'scheduled' : 'meetup_proposed'), meetup: next } }
  }
  const step = quickHelpStep(command.type,session.status,own)
  return { ...request, session: record(step.to,step.event) }
}

export function changeDemoQuickHelp(state: DemoQuickHelpState, actor: DemoPersona,
  input: QuickHelpCommand, now = Date.now()): DemoQuickHelpState {
  const command = quickHelpCommand(input)
  if (command.type === 'setAvailability') {
    const { availability } = command
    if (Date.parse(availability.availableUntil) <= now) throw new Error('Choose a future availability window.')
    const previous = state.availability[actor]?.filter(item => !sameCapability(item,availability)) ?? []
    return { ...state, availability: { ...state.availability, [actor]: [...previous,availability] } }
  }
  const request = state.requests.find(item => item.id === command.helpRequestId)
  if (command.type === 'createRequest') {
    if (request) throw new Error('That help request was already posted.')
    if (Date.parse(command.request.availableUntil) - now < command.request.durationMins * minute) {
      throw new Error('Choose a future window that fits the help duration.')
    }
    return { ...state, requests: [create(command.helpRequestId,actor,command.request),...state.requests] }
  }
  if (!request || request.cancelled) throw new Error('Help request was not found.')
  const { claim, session } = request
  const own = request.requesterName === actor
  const replace = (next: DemoRequest) => ({ ...state, requests: state.requests.map(item => item === request ? next : item) })
  if (command.type === 'claimRequest') {
    if (!canClaim(state,request,actor,now)) throw new Error('This request is no longer available to claim.')
    const fee = command.proposedFeeBdt
    const offering = state.availability[actor]?.find(item => sameCapability(item,request) &&
      compensationFits(item.helpMode,request.compensation))
    const mode = offering?.helpMode ?? 'volunteer'
    const canCharge = mode === 'paid' || mode === 'both'
    if (request.compensation === 'free' && fee !== null) throw new Error('This request is for free help. Do not propose a fee.')
    if (request.compensation === 'paid' && fee === null) throw new Error('Propose your session fee in BDT for this paid request.')
    if (request.compensation === 'either' && fee !== null && !canCharge) throw new Error('You declared volunteer help. Do not propose a fee.')
    if (request.compensation === 'either' && fee === null && mode === 'paid') {
      throw new Error('Propose your session fee in BDT for this paid arrangement.')
    }
    if (fee !== null && request.maxBudgetBdt !== null && fee > request.maxBudgetBdt) {
      throw new Error('Your proposed fee is above the requester budget.')
    }
    return replace({ ...request, claim: { id: uuid(), helperId: actor, helperName: actor, status: 'pending', claimedAt: iso(now),
      proposedFeeBdt: fee, agreedFeeBdt: null, feeAgreedAt: null, feeRevisionBdt: null, feeRevisionBy: null } })
  }
  if (command.type === 'cancelRequest') {
    if (!own || session?.status === 'resolved') throw new Error('This request cannot be cancelled.')
    const pastSessions = claim && session ? [{ claimId: claim.id, helperName: claim.helperName,
      session: { ...session, status: 'cancelled' as const, history: [...session.history,event('cancelled',now)] } },...request.pastSessions] : request.pastSessions
    return replace({ ...request, cancelled: true, session: null, claim: null, pastSessions })
  }
  if (command.type === 'acceptClaim' || command.type === 'declineClaim') {
    if (!own || !claim || claim.id !== command.claimId || claim.status !== 'pending') throw new Error('This claim is no longer pending.')
    if (command.type === 'declineClaim') return replace({ ...request, claim: null })
    if (Date.parse(request.availableUntil) - now < request.durationMins * minute) throw new Error('This request has expired.')
    return replace({ ...request, claim: { ...claim, status: 'accepted', agreedFeeBdt: claim.proposedFeeBdt,
      feeAgreedAt: claim.proposedFeeBdt !== null ? iso(now) : null }, session: { status: 'awaiting_meetup', meetup: null,
      sharedWindow: null, messages: [], history: [event('claimed',Date.parse(claim.claimedAt)),event('accepted',now)] } })
  }
  return replace(updateSession(state,request,actor,command,now))
}

import type { InvitationStatus, QuickHelpAvailability, QuickHelpCommand, QuickHelpDraft, QuickHelpEvent, QuickHelpNotification,
  QuickHelpPastSession, QuickHelpRequestView, QuickHelpSession, QuickHelpSessionCommand } from './quickHelpContract.js'
import { quickHelpSummary, type QuickHelpSummary } from './quickHelpContract.js'
import { quickHelpCommand } from './quickHelpInput.js'
import { quickHelpStep } from './quickHelpRules.js'
import { personas, updateMeetup, uuid } from './skillExchange.js'

export type DemoPersona = typeof personas[number]
type DemoClaim = NonNullable<QuickHelpRequestView['claim']> & { helperName: DemoPersona; claimedAt: string }
type DemoInvitation = { id: string; helperName: DemoPersona; position: number; status: InvitationStatus;
  respondBy: string; responseMins?: number; activateAfter?: string }
type DemoRequest = QuickHelpDraft & {
  id: string; requesterName: DemoPersona; cancelled: boolean; claim: DemoClaim | null
  handoffNote: string | null; session: QuickHelpSession | null; pastSessions: QuickHelpPastSession[]
  // Optional because demos saved on this device before invitations existed have no list.
  invitations?: DemoInvitation[]
  offers?: DemoOffer[]
}
type DemoOffer = { studentName: DemoPersona; proposedFeeBdt: number | null;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled'; createdAt: string }
// userId/invitationId/deliverAfter are delivery bookkeeping; readers only ever see the shared shape.
type DemoNotification = QuickHelpNotification & { userId: DemoPersona; invitationId?: string; deliverAfter: string }
export type DemoQuickHelpState = { requests: DemoRequest[]; availability: Partial<Record<DemoPersona, QuickHelpAvailability[]>>;
  notifications?: DemoNotification[] }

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

function fits(state: DemoQuickHelpState, request: DemoRequest, actor: DemoPersona, now: number) {
  return !request.cancelled && !request.claim && actor !== request.requesterName &&
    !request.pastSessions.some(past => past.helperName === actor && past.session.status === 'relayed') &&
    !!sharedWindow(state,request,actor,now)
}

// Stored 'pending' means unanswered, exactly like the server. The visible state derives
// from the row's own window, and a claim under review freezes the whole queue.
function shownStatus(invitation: DemoInvitation, claimActive: boolean, now: number): InvitationStatus {
  if (invitation.status !== 'pending') return invitation.status
  if (claimActive) return 'queued'
  if (now < (invitation.activateAfter ? Date.parse(invitation.activateAfter) : 0)) return 'queued'
  if (now < Date.parse(invitation.respondBy)) return 'pending'
  return 'expired'
}
const invitationFor = (request: DemoRequest, actor: DemoPersona) => request.invitations?.find(item => item.helperName === actor)

// Helpers who already answered stay out of suggestions and cannot be invited again;
// cancelled and expired rows can be invited again, so they do not block.
function invitationBlocks(invite: DemoInvitation | undefined, now: number) {
  return !!invite && (invite.status === 'declined' || invite.status === 'accepted' ||
    (invite.status === 'pending' && Date.parse(invite.respondBy) > now))
}

// The community fallback is pure derivation, mirroring the server: open, unclaimed,
// time remaining, no live queue, and no invitable registered candidate left.
function communityOpen(state: DemoQuickHelpState, request: DemoRequest, now: number) {
  if (request.cancelled || request.claim) return false
  if (Date.parse(request.availableUntil) - Math.max(now,Date.parse(request.availableFrom)) < request.durationMins * minute) return false
  const live = (request.invitations ?? []).some(item => item.status === 'pending' && Date.parse(item.respondBy) > now)
  if (live) return false
  return !personas.some(name => name !== request.requesterName && fits(state,request,name,now) &&
    !invitationBlocks(invitationFor(request,name),now))
}

// There is no open pool: only the helper whose invitation is active right now can answer.
function activeInvitation(request: DemoRequest, actor: DemoPersona, now: number) {
  const invite = invitationFor(request,actor)
  return invite && !request.claim && shownStatus(invite,false,now) === 'pending' ? invite : null
}

function canClaim(state: DemoQuickHelpState, request: DemoRequest, actor: DemoPersona, now: number) {
  return fits(state,request,actor,now) && !!activeInvitation(request,actor,now)
}

// Re-chains the unanswered rows as a fresh queue starting now. Rows whose deadline honestly
// passed before liveAfter stay expired; everyone else's window is rewritten in position order.
function rechain(invitations: DemoInvitation[], now: number, liveAfter: number) {
  const live = invitations.filter(item => item.status === 'pending' && Date.parse(item.respondBy) > liveAfter)
  const order = new Map(live.map((item,index) => [item.id,index]))
  return invitations.map(item => {
    const index = order.get(item.id)
    if (index === undefined) return item
    const windowMins = item.responseMins ?? 30
    return { ...item, activateAfter: iso(now + index * windowMins * minute),
      respondBy: iso(now + (index + 1) * windowMins * minute) }
  })
}

function closeInvitations(request: DemoRequest, now: number) {
  return request.invitations?.map(item => item.status === 'pending'
    ? { ...item, status: Date.parse(item.respondBy) <= now ? 'expired' as const : 'cancelled' as const } : item)
}

// Mirrors the server: re-chained windows move undelivered invitation notifications with them.
function mirrorDelivery(state: DemoQuickHelpState, invitations: DemoInvitation[], now: number): DemoQuickHelpState {
  const windows = new Map(invitations.map(item => [item.id, item.activateAfter ?? item.respondBy]))
  if (!state.notifications) return state
  return { ...state, notifications: state.notifications.map(note =>
    note.kind === 'invitation' && note.invitationId && windows.has(note.invitationId) && Date.parse(note.deliverAfter) > now
      ? { ...note, deliverAfter: windows.get(note.invitationId)! } : note) }
}

// Mirrors the server: invitations cancelled before their window never surface as notifications.
function dropUndelivered(state: DemoQuickHelpState, requestId: string, now: number): DemoQuickHelpState {
  if (!state.notifications) return state
  return { ...state, notifications: state.notifications.filter(note =>
    !(note.helpRequestId === requestId && note.kind === 'invitation' && Date.parse(note.deliverAfter) > now)) }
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
    const { cancelled, claim, session, description, handoffNote, pastSessions: _pastSessions, invitations: sent = [], ...preview } = request
    const invite = invitationFor(request,actor)
    const claimActive = !!claim
    const invitation = invite ? { id: invite.id, status: shownStatus(invite,claimActive,now), respondBy: invite.respondBy } : null
    const expired = Date.parse(request.availableUntil) - Math.max(now,Date.parse(request.availableFrom)) < request.durationMins * minute
    const status = cancelled ? 'cancelled' : session?.status === 'resolved' ? 'resolved' : accepted ? 'accepted'
      : expired ? 'expired' : claim ? 'claimed' : 'open'
    if (!own && status === 'open' && (activeInvitation(request,actor,now) || communityOpen(state,request,now))) {
      discovery.push(quickHelpSummary({ ...preview, canClaim: claimable, invitation, canOffer: communityOpen(state,request,now) &&
        !(invite && (invite.status === 'declined' || invite.status === 'accepted')) &&
        !request.offers?.some(offer => offer.studentName === actor),
        myOffer: request.offers?.find(offer => offer.studentName === actor)
          ? { proposedFeeBdt: request.offers.find(offer => offer.studentName === actor)!.proposedFeeBdt,
              status: request.offers.find(offer => offer.studentName === actor)!.status } : null }))
    }
    const offerVisible = request.offers?.some(offer => offer.studentName === actor)
    if (!own && !helping && !claimable && !visibleSessions.length && invitation?.status !== 'pending' && !offerVisible) continue
    const recommendations = own && status === 'open' ? personas.flatMap(name => {
      if (!fits(state,request,name,now) || invitationBlocks(invitationFor(request,name),now)) return []
      const capability = state.availability[name]?.find(item => sameCapability(item,request))
      const reasons = ['Declared topic match','Availability fits the session',`Available ${request.meetingMode === 'online' ? 'online' : 'on campus'}`]
      const sameCourse = !!request.courseCode && request.courseCode === capability?.courseCode
      if (sameCourse) reasons.push('Same course')
      const window = sharedWindow(state,request,name,now)!
      const overlap = Date.parse(window.availableUntil) - Math.max(now,Date.parse(window.availableFrom))
      return [{ id: name, name, reasons, sameCourse, overlap, helpMode: capability?.helpMode ?? 'volunteer' as const,
        defaultRateBdt: capability?.defaultRateBdt ?? null, semantic: false, explanation: null, tier: 'best' as const }]
    }).sort((a,b) => Number(b.sameCourse)-Number(a.sameCourse) || b.overlap-a.overlap || a.name.localeCompare(b.name)) : []
    const myOffer = request.offers?.find(offer => offer.studentName === actor) ?? null
    const canOffer = communityOpen(state,request,now) && !own && !myOffer && !visibleSessions.length &&
      !(invite && (invite.status === 'declined' || invite.status === 'accepted'))
    requests.push({ ...preview, requesterId: request.requesterName, status, canClaim: claimable, relayed: !!handoffNote,
      offers: own ? (request.offers ?? []).map(offer => ({ studentId: offer.studentName, studentName: offer.studentName,
        studentProgram: null, studentFaculty: null, studentSkills: [], proposedFeeBdt: offer.proposedFeeBdt,
        status: offer.status, createdAt: offer.createdAt })) : [],
      myOffer: myOffer ? { proposedFeeBdt: myOffer.proposedFeeBdt, status: myOffer.status } : null,
      canOffer,
      description: own || (helping && accepted) ? description : null,
      handoffNote: own || (helping && accepted) ? handoffNote : null,
      claim: own || helping ? claim : null, pastSessions: visibleSessions, recommendations, invitation,
      invitations: own ? sent.map(item => ({ id: item.id, helperId: item.helperName, helperName: item.helperName,
        position: item.position, status: shownStatus(item,claimActive,now), respondBy: item.respondBy })) : [],
      session: (own || helping) && session && claim ? { ...session, sharedWindow: sharedWindow(state,request,claim.helperName,now) } : null })
  }
  const notifications: QuickHelpNotification[] = (state.notifications ?? [])
    .filter(note => note.userId === actor && Date.parse(note.deliverAfter) <= now)
    .map((note,index) => ({ note,index }))
    .sort((a,b) => b.note.createdAt.localeCompare(a.note.createdAt) || b.index - a.index)
    .map(item => item.note).slice(0,20)
    .map(({ userId: _user, invitationId: _invite, deliverAfter: _deliver, ...note }) => note)
  return { requests, discovery, availability: (state.availability[actor] ?? []).filter(item => Date.parse(item.availableUntil) > now),
    notifications }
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
  if (command.type === 'readNotifications') {
    return { ...state, notifications: state.notifications?.map(note =>
      note.userId === actor && !note.read && Date.parse(note.deliverAfter) <= now ? { ...note, read: true } : note) }
  }
  const tell = (next: DemoQuickHelpState, notes: Omit<DemoNotification,'id' | 'createdAt' | 'read'>[]): DemoQuickHelpState =>
    notes.length ? { ...next, notifications: [...(next.notifications ?? []),
      ...notes.map(note => ({ ...note, id: uuid(), createdAt: iso(now), read: false }))] } : next
  const notice = (userId: DemoPersona, kind: DemoNotification['kind'], title: string, requestId: string, body: string,
    deliverAfter: string, invitationId?: string): Omit<DemoNotification,'id' | 'createdAt' | 'read'> =>
    ({ userId, kind, title, helpRequestId: requestId, body, deliverAfter, invitationId })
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
  if (command.type === 'offerHelp') {
    if (own) throw new Error('You cannot offer help on your own request.')
    if (!communityOpen(state,request,now)) throw new Error('This request is being handled through registered-helper invitations.')
    const invite = invitationFor(request,actor)
    if (invite && (invite.status === 'declined' || invite.status === 'accepted')) {
      throw new Error('You already answered an invitation for this request.')
    }
    if (request.offers?.some(offer => offer.studentName === actor)) throw new Error('You have already submitted an offer for this request.')
    const fee = command.proposedFeeBdt
    if (request.compensation === 'free' && fee !== null) throw new Error('This request is for free help. Do not propose a fee.')
    if (request.compensation === 'paid' && fee === null) throw new Error('Propose your session fee in BDT for this paid request.')
    if (fee !== null && request.maxBudgetBdt !== null && fee > request.maxBudgetBdt) {
      throw new Error('Your proposed fee is above the requester budget.')
    }
    return tell(replace({ ...request, offers: [...(request.offers ?? []),
      { studentName: actor, proposedFeeBdt: fee, status: 'pending' as const, createdAt: iso(now) }] }),
    [notice(request.requesterName,'offer',`${actor} offered to help`,request.id,request.title,iso(now))])
  }
  if (command.type === 'acceptOffer' || command.type === 'rejectOffer') {
    if (!own) throw new Error('Help request was not found.')
    const offer = request.offers?.find(item => item.studentName === command.studentId && item.status === 'pending')
    if (!offer) throw new Error('This offer is no longer pending.')
    const answered = request.offers!.map(item => item === offer
      ? { ...item, status: (command.type === 'acceptOffer' ? 'accepted' : 'rejected') as 'accepted' | 'rejected' } : item)
    if (command.type === 'rejectOffer') return replace({ ...request, offers: answered })
    if (Date.parse(request.availableUntil) - now < request.durationMins * minute) throw new Error('This request has expired.')
    if (claim) throw new Error('This request already has a helper.')
    // Accepting assigns the helper in one step: accepted claim, session, closed invitations,
    // and every other pending offer cancelled — mirroring the server.
    const closed = answered.map(item => item.status === 'pending' ? { ...item, status: 'cancelled' as const } : item)
    const fee = offer.proposedFeeBdt
    return dropUndelivered(tell(replace({ ...request, offers: closed,
      claim: { id: uuid(), helperId: offer.studentName, helperName: offer.studentName, status: 'accepted', claimedAt: iso(now),
        proposedFeeBdt: fee, agreedFeeBdt: fee, feeAgreedAt: fee !== null ? iso(now) : null, feeRevisionBdt: null, feeRevisionBy: null },
      invitations: closeInvitations(request,now),
      session: { status: 'awaiting_meetup', meetup: null, sharedWindow: null, messages: [],
        history: [event('claimed',now),event('accepted',now)] } }),
    [notice(offer.studentName,'offer_accepted',`${actor} accepted your offer`,request.id,request.title,iso(now))]),request.id,now)
  }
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
    return tell(replace({ ...request, claim: { id: uuid(), helperId: actor, helperName: actor, status: 'pending', claimedAt: iso(now),
      proposedFeeBdt: fee, agreedFeeBdt: null, feeAgreedAt: null, feeRevisionBdt: null, feeRevisionBy: null },
      invitations: request.invitations?.map(item => item.helperName === actor && item.status === 'pending'
        ? { ...item, status: 'accepted' as const } : item) }),
    [notice(request.requesterName,'accepted',`${actor} accepted your invitation`,request.id,request.title,iso(now),
      invitationFor(request,actor)?.id)])
  }
  if (command.type === 'inviteHelpers') {
    if (!own || claim || Date.parse(request.availableUntil) - now < request.durationMins * minute) {
      throw new Error('This request cannot be sent to helpers right now.')
    }
    const sent = request.invitations ?? []
    if (sent.some(item => item.status === 'pending' && Date.parse(item.respondBy) > now)) {
      throw new Error('Wait for the current invitations to be answered before sending more.')
    }
    const picked = command.helperIds.map(name => {
      const helper = personas.find(persona => persona === name)
      // Helpers who already answered stay blocked; cancelled and expired rows can be invited again.
      const blocked = helper && invitationBlocks(invitationFor(request,helper),now)
      if (!helper || blocked || !fits(state,request,helper,now)) {
        throw new Error('Some selected helpers are no longer available. Refresh the suggestions and choose again.')
      }
      return helper
    })
    // Only the first pick is asked right away; the rest queue behind in the chosen order.
    // Re-invited helpers keep no old row: their fresh invitation replaces it.
    const fresh = sent.filter(item => !picked.includes(item.helperName))
    const base = Math.max(0,...sent.map(item => item.position))
    const rows = picked.map((helperName,index) => ({ id: uuid(), helperName,
      position: base + index + 1, status: 'pending' as const, responseMins: command.responseMins,
      activateAfter: iso(now + index * command.responseMins * minute),
      respondBy: iso(now + (index + 1) * command.responseMins * minute) }))
    return tell(replace({ ...request, invitations: [...fresh,...rows] }),
      rows.map(row => notice(row.helperName,'invitation',`${actor} invited you to help`,request.id,request.title,row.activateAfter,row.id)))
  }
  if (command.type === 'declineInvitation') {
    const invite = invitationFor(request,actor)
    if (!invite || shownStatus(invite,!!claim,now) !== 'pending') throw new Error('This invitation is no longer waiting for your answer.')
    // A decline frees the queue early, so the remaining helpers move up right away.
    const answered = request.invitations?.map(item => item === invite ? { ...item, status: 'declined' as const } : item) ?? []
    const chained = rechain(answered,now,now)
    return mirrorDelivery(tell(replace({ ...request, invitations: chained }),
      [notice(request.requesterName,'declined',`${actor} declined your invitation`,request.id,request.title,iso(now),invite.id)]),chained,now)
  }
  if (command.type === 'cancelRequest') {
    if (!own || session?.status === 'resolved') throw new Error('This request cannot be cancelled.')
    const pastSessions = claim && session ? [{ claimId: claim.id, helperName: claim.helperName,
      session: { ...session, status: 'cancelled' as const, history: [...session.history,event('cancelled',now)] } },...request.pastSessions] : request.pastSessions
    return dropUndelivered(replace({ ...request, cancelled: true, session: null, claim: null, pastSessions,
      invitations: closeInvitations(request,now),
      offers: request.offers?.map(item => item.status === 'pending' ? { ...item, status: 'cancelled' as const } : item) }),request.id,now)
  }
  if (command.type === 'acceptClaim' || command.type === 'declineClaim') {
    if (!own || !claim || claim.id !== command.claimId || claim.status !== 'pending') throw new Error('This claim is no longer pending.')
    // Passing on this helper hands the request to the next one in the queue.
    if (command.type === 'declineClaim') {
      const chained = rechain(request.invitations ?? [],now,Date.parse(claim.claimedAt))
      return mirrorDelivery(replace({ ...request, claim: null, invitations: chained }),chained,now)
    }
    if (Date.parse(request.availableUntil) - now < request.durationMins * minute) throw new Error('This request has expired.')
    return dropUndelivered(replace({ ...request, claim: { ...claim, status: 'accepted', agreedFeeBdt: claim.proposedFeeBdt,
      feeAgreedAt: claim.proposedFeeBdt !== null ? iso(now) : null }, invitations: closeInvitations(request,now),
      session: { status: 'awaiting_meetup', meetup: null,
      sharedWindow: null, messages: [], history: [event('claimed',Date.parse(claim.claimedAt)),event('accepted',now)] } }),request.id,now)
  }
  return replace(updateSession(state,request,actor,command,now))
}

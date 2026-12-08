import type { ExchangeSection, HelpSection } from './navigation'
import { activityLink } from './navigation'
import type { QuickHelpRequestView } from './quickHelpContract'
import type { ExchangeState, Ring } from './skillExchange'

export function personalRings(exchange: ExchangeState, actor: string) {
  const ownIds = new Set(exchange.intents.filter(intent => intent.userId === actor).map(intent => intent.id))
  return exchange.rings.filter(ring => ring.members.some(member => ownIds.has(member.intentId)))
}

export function personalHelp(requests: QuickHelpRequestView[], actor: string) {
  return requests.filter(request => request.requesterId === actor || request.claim?.helperId === actor ||
    request.invitation?.status === 'pending' || request.pastSessions.length)
}

export function ringSection(ring: Ring): ExchangeSection {
  return ring.status === 'proposed' ? 'invitations' : ring.status === 'locked' ? 'rings' : 'history'
}

export function isClosedHelp(request: QuickHelpRequestView) {
  return ['resolved','cancelled','expired'].includes(request.status)
}

export function helpSection(request: QuickHelpRequestView, actor: string): HelpSection {
  if (isClosedHelp(request)) return 'history'
  if (!request.claim && request.requesterId !== actor) return request.invitation?.status === 'pending' ? 'helping' : 'history'
  if (request.session) return 'sessions'
  return request.requesterId === actor ? 'requests' : 'helping'
}

export function activityCounts(rings: Ring[], requests: QuickHelpRequestView[], actor: string) {
  const swaps = rings.filter(ring => ring.status === 'completed').length
  const helpDone = requests.filter(request => request.status === 'resolved' && request.session?.status === 'resolved')
  const received = helpDone.filter(request => request.requesterId === actor).length
  return { active: rings.filter(ring => ring.status === 'locked').length,
    open: requests.filter(request => request.requesterId === actor && ['open','claimed'].includes(request.status)).length,
    swaps, provided: helpDone.length - received, received, completed: swaps + helpDone.length }
}

export type ActivityLink = { href: string; label: string; detail: string; attention: boolean }

export function ongoingActivity(exchange: ExchangeState, rings: Ring[], requests: QuickHelpRequestView[], actor: string): ActivityLink[] {
  const ownIds = new Set(exchange.intents.filter(intent => intent.userId === actor).map(intent => intent.id))
  const swaps = rings.filter(ring => ring.status === 'locked' || ring.status === 'proposed').map(ring => {
    const member = ring.members.find(candidate => ownIds.has(candidate.intentId))
    const needsAcceptance = ring.status === 'proposed' && !member?.accepted
    const confirmMeetup = ring.status === 'locked' && ring.meetup && Date.parse(ring.meetup.startsAt) > Date.now()
      && !ring.meetup.confirmedUserIds.includes(actor)
    const needsCompletion = ring.status === 'locked' && !member?.completed
    const detail = needsAcceptance ? 'Accept your role' : ring.status === 'proposed' ? 'Waiting for other students'
      : confirmMeetup ? 'Confirm the meetup' : needsCompletion ? 'Mark your help done' : 'Waiting for others to finish'
    return { href: activityLink('exchange',ringSection(ring),ring.id), label: `${ring.members.length}-way Swap Ring`,
      detail, attention: needsAcceptance || !!confirmMeetup || needsCompletion }
  })
  const help = requests.filter(request => helpSection(request,actor) !== 'history').map(request => {
    const own = request.requesterId === actor
    const confirmClaim = own && request.claim?.status === 'pending'
    const answerInvitation = !own && !request.claim && request.invitation?.status === 'pending'
    const meetup = request.session?.meetup
    const confirmMeetup = request.session?.status === 'awaiting_meetup' && meetup && Date.parse(meetup.startsAt) > Date.now()
      && !meetup.confirmedUserIds.includes(actor)
    const resolve = own && request.session?.status === 'help_provided'
    const finish = !own && request.session?.status === 'in_progress'
    const inQueue = request.invitations.some(item => item.status === 'pending' || item.status === 'queued')
    // Without a live invitation the request reaches nobody, so the requester has to act —
    // unless the community fallback is already carrying it (no invitable candidates left).
    const communityCarried = own && request.status === 'open' && !request.claim && !inQueue && !request.recommendations.length
    const needsHelpers = own && request.status === 'open' && !request.claim && !inQueue && !communityCarried
    const pendingOffers = own && (request.offers ?? []).some(offer => offer.status === 'pending')
    const detail = confirmClaim ? 'Review the helper’s claim' : answerInvitation ? 'Answer the invitation to help'
      : pendingOffers ? 'Review community offers'
      : confirmMeetup ? 'Confirm the meetup' : resolve ? 'Confirm resolution' : finish ? 'Mark help provided'
        : request.status === 'claimed' ? 'Waiting for requester approval' : request.status !== 'open' ? 'View help session'
          : needsHelpers ? request.invitations.length ? 'Invitations unanswered — choose more helpers' : 'Choose helpers to invite'
            : inQueue ? 'Waiting for invited helpers' : communityCarried ? 'Open to community offers' : 'Waiting for a helper'
    return { href: activityLink('quick-help',helpSection(request,actor),request.id), label: request.title,
      detail, attention: confirmClaim || answerInvitation || pendingOffers || !!confirmMeetup || resolve || finish || needsHelpers }
  })
  return [...swaps,...help].sort((a,b) => Number(b.attention) - Number(a.attention))
}

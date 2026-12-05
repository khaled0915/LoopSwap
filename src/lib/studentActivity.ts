import type { ExchangeSection, HelpSection } from './navigation'
import { activityLink } from './navigation'
import type { QuickHelpRequestView } from './quickHelpContract'
import type { ExchangeState, Ring } from './skillExchange'

export function personalRings(exchange: ExchangeState, actor: string) {
  const ownIds = new Set(exchange.intents.filter(intent => intent.userId === actor).map(intent => intent.id))
  return exchange.rings.filter(ring => ring.members.some(member => ownIds.has(member.intentId)))
}

export function personalHelp(requests: QuickHelpRequestView[], actor: string) {
  return requests.filter(request => request.requesterId === actor || request.claim?.helperId === actor || request.pastSessions.length)
}

export function ringSection(ring: Ring): ExchangeSection {
  return ring.status === 'proposed' ? 'invitations' : ring.status === 'locked' ? 'rings' : 'history'
}

export function isClosedHelp(request: QuickHelpRequestView) {
  return ['resolved','cancelled','expired'].includes(request.status)
}

export function helpSection(request: QuickHelpRequestView, actor: string): HelpSection {
  if (isClosedHelp(request) || (!request.claim && request.requesterId !== actor)) return 'history'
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
    const meetup = request.session?.meetup
    const confirmMeetup = request.session?.status === 'awaiting_meetup' && meetup && Date.parse(meetup.startsAt) > Date.now()
      && !meetup.confirmedUserIds.includes(actor)
    const resolve = own && request.session?.status === 'help_provided'
    const finish = !own && request.session?.status === 'in_progress'
    const detail = confirmClaim ? 'Review the helper’s claim' : confirmMeetup ? 'Confirm the meetup'
      : resolve ? 'Confirm resolution' : finish ? 'Mark help provided' : request.status === 'open' ? 'Waiting for a helper'
        : request.status === 'claimed' ? 'Waiting for requester approval' : 'View help session'
    return { href: activityLink('quick-help',helpSection(request,actor),request.id), label: request.title,
      detail, attention: confirmClaim || !!confirmMeetup || resolve || finish }
  })
  return [...swaps,...help].sort((a,b) => Number(b.attention) - Number(a.attention))
}

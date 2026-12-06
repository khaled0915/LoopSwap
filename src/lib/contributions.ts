import type { QuickHelpRequestView } from './quickHelpContract.js'
import type { ExchangeState } from './skillExchange.js'

export const skillExchangePoints = 10
export const quickHelpPoints = 10
export type ContributionActivity = 'skill_exchange' | 'quick_help'
export type LeaderboardCategory = 'overall' | ContributionActivity
export type LeaderboardPeriod = 'week' | 'month' | 'all'

export type ContributionEvent = {
  userId: string
  name: string
  activityType: ContributionActivity
  sourceId: string
  points: number
  label: string
  createdAt: string
}

const weekdays: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }

/** Monday 00:00 or the first of the month, in Asia/Dhaka. */
export function periodStart(period: LeaderboardPeriod, now: Date): Date | null {
  if (period === 'all') return null
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now).split('-').map(Number)
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Dhaka', weekday: 'short' }).format(now)
  const startDay = period === 'month' ? 1 : day - weekdays[weekday]
  return new Date(Date.UTC(year, month - 1, startDay, -6, 0, 0, 0))
}

export function exchangeContributions(exchange: ExchangeState, at: string): ContributionEvent[] {
  const names = new Map(exchange.profiles.map(profile => [profile.id, profile.name]))
  return exchange.rings.filter(ring => ring.status === 'completed').flatMap(ring => {
    const seen = new Set<string>()
    return ring.members.flatMap(member => {
      const intent = exchange.intents.find(item => item.id === member.intentId)
      if (!intent || seen.has(intent.userId)) return []
      seen.add(intent.userId)
      return [{ userId: intent.userId, name: names.get(intent.userId) ?? intent.userName, activityType: 'skill_exchange' as const,
        sourceId: ring.id, points: skillExchangePoints, label: `${ring.members.length}-way Swap Ring`, createdAt: at }]
    })
  })
}

export function helpContributions(requests: QuickHelpRequestView[], at: string): ContributionEvent[] {
  return requests.flatMap(request => request.status === 'resolved' && request.session?.status === 'resolved' && request.claim
    ? [{ userId: request.claim.helperId, name: request.claim.helperName, activityType: 'quick_help' as const,
      sourceId: request.claim.id, points: quickHelpPoints, label: 'Resolved Quick Help', createdAt: at }] : [])
}

export type RankedStudent = { rank: number; name: string; points: number; contributions: number }
export type LeaderboardView = {
  leaders: RankedStudent[]
  me: { rank: number | null; points: number; contributions: number; hidden: boolean;
    history: { label: string; points: number; createdAt: string; activityType: ContributionActivity }[] }
}

export function rankContributions(events: ContributionEvent[], options: {
  category: LeaderboardCategory; period: LeaderboardPeriod; now: Date; viewerId: string; hiddenIds?: ReadonlySet<string>
}): LeaderboardView {
  const start = periodStart(options.period, options.now)?.getTime() ?? null
  const matching = events.filter(event => (options.category === 'overall' || event.activityType === options.category)
    && (start === null || Date.parse(event.createdAt) >= start))
  const totals = new Map<string, RankedStudent & { userId: string }>()
  for (const event of matching) {
    const current = totals.get(event.userId) ?? { rank: 0, name: event.name, points: 0, contributions: 0, userId: event.userId }
    current.points += event.points
    current.contributions += 1
    current.name = event.name
    totals.set(event.userId, current)
  }
  const hidden = options.hiddenIds ?? new Set<string>()
  const visible = [...totals.values()].filter(row => !hidden.has(row.userId))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
  let previous = -1
  visible.forEach((row, index) => {
    row.rank = row.points === previous ? visible[index - 1].rank : index + 1
    previous = row.points
  })
  const mine = totals.get(options.viewerId)
  const shown = visible.find(row => row.userId === options.viewerId)
  return {
    leaders: visible.slice(0, 50).map(row => ({ rank: row.rank, name: row.name, points: row.points, contributions: row.contributions })),
    me: {
      rank: shown?.rank ?? null,
      points: mine?.points ?? 0,
      contributions: mine?.contributions ?? 0,
      hidden: hidden.has(options.viewerId),
      history: matching.filter(event => event.userId === options.viewerId)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 20)
        .map(event => ({ label: event.label, points: event.points, createdAt: event.createdAt, activityType: event.activityType })),
    },
  }
}

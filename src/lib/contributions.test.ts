import { expect, it } from 'vitest'
import { exchangeContributions, helpContributions, periodStart, rankContributions, type ContributionEvent } from './contributions'
import type { QuickHelpRequestView } from './quickHelpContract'
import { seed } from './skillExchange'

const at = '2026-12-06T18:30:00.000Z'
const event = (userId: string, name: string, points = 10, createdAt = at): ContributionEvent => ({
  userId, name, points, createdAt, activityType: 'skill_exchange', sourceId: userId, label: '2-way Swap Ring',
})

it('counts only completed rings and confirmed help, once per student', () => {
  const exchange = seed()
  exchange.rings = [{ id: 'ring', status: 'completed', members: [
    { intentId: exchange.intents[0].id, accepted: true, completed: true },
    { intentId: exchange.intents[0].id, accepted: true, completed: true },
  ] }]
  expect(exchangeContributions(exchange, at)).toHaveLength(1)
  exchange.rings[0].status = 'locked'
  expect(exchangeContributions(exchange, at)).toEqual([])
  const resolved = { status: 'resolved', claim: { id: 'claim', helperId: 'helper', helperName: 'Rafi', status: 'accepted' },
    session: { status: 'resolved' } } as QuickHelpRequestView
  expect(helpContributions([resolved], at).map(item => item.userId)).toEqual(['helper'])
  expect(helpContributions([{ ...resolved, status: 'accepted', session: { status: 'in_progress' } } as QuickHelpRequestView], at)).toEqual([])
  expect(helpContributions([{ ...resolved, session: { status: 'relayed' } } as QuickHelpRequestView], at)).toEqual([])
})

it('uses Asia/Dhaka weeks and months and gives tied scores the same rank', () => {
  const now = new Date('2026-12-06T19:00:00.000Z')
  expect(periodStart('week', now)?.toISOString()).toBe('2026-12-06T18:00:00.000Z')
  expect(periodStart('month', now)?.toISOString()).toBe('2026-11-30T18:00:00.000Z')
  const events = [event('a', 'Ara'), event('b', 'Bea'), event('c', 'Cara', 20), event('a', 'Ara', 10, '2026-11-01T00:00:00.000Z')]
  const board = rankContributions(events, { category: 'overall', period: 'week', now, viewerId: 'a', hiddenIds: new Set(['b']) })
  expect(board.leaders.map(row => [row.name, row.rank, row.points])).toEqual([['Cara', 1, 20], ['Ara', 2, 10]])
  expect(board.me).toMatchObject({ rank: 2, points: 10, hidden: false })
  const hidden = rankContributions(events, { category: 'overall', period: 'all', now, viewerId: 'b', hiddenIds: new Set(['b']) })
  expect(hidden.leaders.some(row => row.name === 'Bea')).toBe(false)
  expect(hidden.me).toMatchObject({ rank: null, points: 10, hidden: true })
  expect(rankContributions([event('a', 'Ara'), event('b', 'Bea')], { category: 'overall', period: 'all', now, viewerId: 'a' })
    .leaders.map(row => row.rank)).toEqual([1, 1])
})

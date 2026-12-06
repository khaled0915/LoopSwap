import type { PoolClient } from 'pg'
import { quickHelpPoints, skillExchangePoints, type ContributionActivity, type LeaderboardCategory, type LeaderboardPeriod } from '../src/lib/contributions.js'
import type { ExchangeState } from '../src/lib/skillExchange.js'
import { ApiError } from './exchangeInput.js'
import type { Workspace } from './exchangeAccess.js'

const categories = new Set<LeaderboardCategory>(['overall', 'skill_exchange', 'quick_help'])
const periods = new Set<LeaderboardPeriod>(['week', 'month', 'all'])

export function leaderboardQuery(url: string | undefined) {
  const params = new URL(url ?? '/', 'http://loopswap.local').searchParams
  const category = params.get('category') ?? 'overall'
  const period = params.get('period') ?? 'all'
  if (!categories.has(category as LeaderboardCategory) || !periods.has(period as LeaderboardPeriod)) {
    throw new ApiError(400, 'Choose a leaderboard category and time period.')
  }
  return { category: category as LeaderboardCategory, period: period as LeaderboardPeriod }
}

async function insertAward(db: PoolClient, workspace: Workspace, userId: string, activity: ContributionActivity,
  sourceId: string, points: number, label: string) {
  await db.query(`insert into loopswap.contribution_events
    (workspace_id, user_id, activity_type, source_id, points, label)
    values ($1,$2,$3,$4,$5,$6)
    on conflict (workspace_id, activity_type, source_id, user_id) do nothing`,
  [workspace, userId, activity, sourceId, points, label])
}

export async function awardCompletedRings(db: PoolClient, workspace: Workspace, before: ExchangeState, next: ExchangeState) {
  for (const ring of next.rings) {
    if (ring.status !== 'completed' || before.rings.some(item => item.id === ring.id && item.status === 'completed')) continue
    const seen = new Set<string>()
    for (const member of ring.members) {
      const intent = next.intents.find(item => item.id === member.intentId)
      if (!intent || seen.has(intent.userId)) continue
      seen.add(intent.userId)
      await insertAward(db, workspace, intent.userId, 'skill_exchange', ring.id, skillExchangePoints, `${ring.members.length}-way Swap Ring`)
    }
  }
}

export async function awardResolvedHelp(db: PoolClient, workspace: Workspace, helperId: string, claimId: string) {
  await insertAward(db, workspace, helperId, 'quick_help', claimId, quickHelpPoints, 'Resolved Quick Help')
}

export async function clearExchangeAwards(db: PoolClient, workspace: Workspace) {
  await db.query(`delete from loopswap.contribution_events where workspace_id=$1 and activity_type='skill_exchange'`, [workspace])
}

type LeaderRow = { rank: number; name: string; points: number; contributions: number }
type HistoryRow = { label: string; points: number; createdAt: Date; activityType: ContributionActivity }

export async function readLeaderboard(db: PoolClient, userId: string, url?: string) {
  const actor = await db.query<{ workspace: Workspace }>(
    'select workspace_id workspace from loopswap.profiles where user_id=$1', [userId])
  if (!actor.rows[0]) throw new ApiError(403, 'Set your display name first.')
  const { category, period } = leaderboardQuery(url)
  const { workspace } = actor.rows[0]
  const filter = `e.workspace_id=$1
    and ($2::text = 'overall' or e.activity_type = $2)
    and ($3::text = 'all' or e.created_at >= case $3
      when 'week' then date_trunc('week', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka'
      else date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka' end)`
  const { rows: leaders } = await db.query<LeaderRow>(`
    with totals as (
      select e.user_id, p.display_name as name, sum(e.points)::int as points, count(*)::int as contributions,
        coalesce((d.details->>'showOnLeaderboard')::boolean, true) as visible
      from loopswap.contribution_events e
      join loopswap.profiles p on p.workspace_id=e.workspace_id and p.user_id=e.user_id
      left join loopswap.student_profile_details d on d.workspace_id=e.workspace_id and d.user_id=e.user_id
      where ${filter}
      group by e.user_id, p.display_name, visible
    ), ranked as (
      select name, points, contributions, rank() over (order by points desc) as place
      from totals where visible
    )
    select place::int as rank, name, points, contributions from ranked order by place, name limit 50`, [workspace, category, period])
  const { rows: [mine] } = await db.query<{ rank: number | null; points: number; contributions: number; hidden: boolean }>(`
    with totals as (
      select e.user_id, p.display_name as name, sum(e.points)::int as points, count(*)::int as contributions,
        coalesce((d.details->>'showOnLeaderboard')::boolean, true) as visible
      from loopswap.contribution_events e
      join loopswap.profiles p on p.workspace_id=e.workspace_id and p.user_id=e.user_id
      left join loopswap.student_profile_details d on d.workspace_id=e.workspace_id and d.user_id=e.user_id
      where ${filter}
      group by e.user_id, p.display_name, visible
    ), ranked as (
      select user_id, points, contributions, visible, rank() over (order by points desc) as place from totals where visible
    )
    select ranked.place::int as rank, coalesce(totals.points, 0)::int as points, coalesce(totals.contributions, 0)::int as contributions,
      not coalesce(totals.visible, true) as hidden
    from (select 1) anchor
    left join totals on totals.user_id=$4
    left join ranked on ranked.user_id=$4`, [workspace, category, period, userId])
  const { rows: history } = await db.query<HistoryRow>(`
    select e.label, e.points, e.created_at "createdAt", e.activity_type "activityType"
    from loopswap.contribution_events e
    where e.workspace_id=$1 and e.user_id=$4 and ($2::text = 'overall' or e.activity_type = $2)
      and ($3::text = 'all' or e.created_at >= case $3
        when 'week' then date_trunc('week', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka'
        else date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka' end)
    order by e.created_at desc limit 20`, [workspace, category, period, userId])
  return { category, period, leaders, me: {
    rank: mine?.rank ?? null, points: mine?.points ?? 0, contributions: mine?.contributions ?? 0, hidden: mine?.hidden ?? false,
    history: history.map(item => ({ ...item, createdAt: item.createdAt.toISOString() })),
  } }
}

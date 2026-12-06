import { useEffect, useState } from 'react'
import { exchangeContributions, quickHelpPoints, rankContributions, skillExchangePoints, type LeaderboardCategory, type LeaderboardPeriod, type LeaderboardView, type RankedStudent } from '../lib/contributions'
import { initials } from '../lib/profileDetails'
import type { QuickHelpRequestView } from '../lib/quickHelpContract'
import type { ExchangeState } from '../lib/skillExchange'
import { accountClient } from '../lib/supabase'
import { LoadingScreen } from './DemoFeedback'

const categories = [['overall', 'Overall'], ['skill_exchange', 'Skill Exchange'], ['quick_help', 'Quick Help']] as const
const periods = [['week', 'This week'], ['month', 'This month'], ['all', 'All time']] as const
const noDemoHelp: { helperName: string; claimId: string }[] = []

export function Leaderboard({ guest, viewerId, exchange, requests, demoHelp = noDemoHelp }: {
  guest: boolean; viewerId: string; exchange: ExchangeState; requests: QuickHelpRequestView[]
  demoHelp?: { helperName: string; claimId: string }[]
}) {
  const [category, setCategory] = useState<LeaderboardCategory>('overall')
  const [period, setPeriod] = useState<LeaderboardPeriod>('all')
  const [board, setBoard] = useState<LeaderboardView>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const completed = exchange.rings.filter(ring => ring.status === 'completed').map(ring => ring.id).join()
  const resolved = (guest ? demoHelp.map(item => item.claimId) : requests.filter(request => request.status === 'resolved').map(request => request.id)).join()

  useEffect(() => {
    if (!guest) return
    const at = new Date().toISOString()
    const ids = new Map(exchange.profiles.map(profile => [profile.name, profile.id]))
    const help = demoHelp.map(item => ({ userId: ids.get(item.helperName) ?? item.helperName, name: item.helperName,
      activityType: 'quick_help' as const, sourceId: item.claimId, points: quickHelpPoints, label: 'Resolved Quick Help', createdAt: at }))
    setBoard(rankContributions([...exchangeContributions(exchange, at), ...help],
      { category, period, now: new Date(), viewerId }))
    setLoading(false)
    setError('')
  }, [guest, viewerId, category, period, completed, resolved, exchange, demoHelp])

  useEffect(() => {
    if (guest) return
    let cancel = false
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 15000)
    setLoading(true)
    setError('')
    void (async () => {
      try {
        const token = (await accountClient?.auth.getSession())?.data.session?.access_token
        if (!token) throw new Error('Sign in to see the leaderboard.')
        const response = await fetch(`/api/leaderboard?category=${category}&period=${period}`, {
          headers: { Authorization: 'Bearer ' + token }, signal: controller.signal,
        })
        const body = await response.json() as LeaderboardView & { error?: string }
        if (!response.ok) throw new Error(body.error ?? 'The leaderboard is unavailable.')
        if (!cancel) setBoard(body)
      } catch (reason) {
        if (!cancel) setError(reason instanceof Error && reason.name !== 'AbortError' ? reason.message : 'The leaderboard is unavailable.')
      } finally { if (!cancel) setLoading(false) }
    })()
    return () => { cancel = true; controller.abort(); window.clearTimeout(timer) }
  }, [guest, category, period])

  return <>
    <p className="eyebrow">Contributions</p>
    <h1>Leaderboard</h1>
    <p>Earn {skillExchangePoints} points for each student in a completed Swap Ring, and {quickHelpPoints} points when someone confirms the Quick Help you provided.</p>
    <div className="chips" role="group" aria-label="Leaderboard category">{categories.map(([id, label]) =>
      <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}>{label}</button>)}</div>
    <div className="chips" role="group" aria-label="Leaderboard period">{periods.map(([id, label]) =>
      <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>)}</div>
    {loading && !board && <LoadingScreen label="leaderboard" />}
    {error && <p className="notice" role="alert">{error}</p>}
    {board && <>
      <section className="surface" aria-label="Your position">
        <h2>Your position</h2>
        <p>{board.me.hidden ? 'Your name is hidden from other students.' : board.me.rank ? `You are ranked ${board.me.rank}.` : 'You have no ranked contributions in this view.'}</p>
        <p className="meta">{board.me.points} points · {board.me.contributions} completed {board.me.contributions === 1 ? 'activity' : 'activities'}</p>
      </section>
      {!board.leaders.length && <section className="surface"><h2>No contributions yet</h2>
        <p>Completed Swap Rings and confirmed Quick Help will appear here.</p></section>}
      {board.leaders.length > 0 && <Board leaders={board.leaders} />}
      <section className="surface"><h2>Your contribution history</h2>
        {board.me.history.length ? <ul className="rank-list">{board.me.history.map(item => <li key={item.createdAt + item.label}>
          <span><strong>{item.label}</strong><small className="meta">{item.activityType === 'quick_help' ? 'Quick Help' : 'Skill Exchange'}</small></span>
          <b>+{item.points}</b>
        </li>)}</ul> : <p>Completed activities that earn points are listed here.</p>}
      </section>
    </>}
  </>
}

function Board({ leaders }: { leaders: RankedStudent[] }) {
  const row = (student: RankedStudent) => <li key={student.rank + student.name}>
    <span className="rank-no">{student.rank}</span>
    <span className="avatar" aria-hidden="true">{initials(student.name)}</span>
    <span><strong>{student.name}</strong><small className="meta">{student.contributions} completed</small></span>
    <b>{student.points}</b>
  </li>
  return <>
    <ol className="podium" aria-label="Top contributors">{leaders.slice(0, 3).map(row)}</ol>
    {leaders.length > 3 && <ol className="rank-list" start={4} aria-label="More contributors">{leaders.slice(3).map(row)}</ol>}
  </>
}

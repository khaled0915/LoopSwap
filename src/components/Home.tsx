import { ArrowRight, HandHelping, Orbit, Repeat2, Trophy } from 'lucide-react'
import { activityLink, createLink, exploreLink } from '../lib/navigation'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import type { ActivityLink, activityCounts } from '../lib/studentActivity'
import type { recommendedSwaps } from '../lib/swapOpportunities'
import { skillLabel } from '../lib/skillExchange'

export function ActivityLinks({ items }: { items: ActivityLink[] }) {
  return <ul className="dashboard-list">{items.map(item => <li key={item.href}>
    <a href={item.href}><span><strong>{item.label}</strong><small>{item.detail}</small></span><ArrowRight size={16} aria-hidden="true" /></a>
  </li>)}</ul>
}

export function Home({ name, counts, activities, swaps, help, exchangeReady, exchangeError }: {
  name: string; counts: ReturnType<typeof activityCounts>; activities: ActivityLink[];
  swaps: ReturnType<typeof recommendedSwaps>; help: QuickHelpConnection; exchangeReady: boolean; exchangeError: string
}) {
  const hour = Number(new Intl.DateTimeFormat('en-GB',{ timeZone: 'Asia/Dhaka', hour: 'numeric', hourCycle: 'h23' }).format())
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const helpMatches = (help.snapshot?.discovery ?? help.snapshot?.requests ?? []).filter(request => request.canClaim).slice(0,3)
  return <>
    <div className="home-greeting"><h1>{greeting}, {name}</h1><p>What would you like to learn today?</p></div>
    <div className="service-cards">
      <section className="service-card exchange-card"><span className="service-icon"><Repeat2 size={20} /></span>
        <h2>Skill Exchange</h2><p>Teach a skill and learn another through a swap or a Swap Ring.</p>
        <div className="service-actions"><a className="action" href={exploreLink('exchange')}>Explore Exchanges</a>
          <a className="secondary" href={createLink('exchange')}>Create Swap</a></div>
      </section>
      <section className="service-card quick-help-card"><span className="service-icon"><HandHelping size={20} /></span>
        <h2>Quick Help</h2><p>Get help with one problem, without a skill in return.</p>
        <div className="service-actions"><a className="action" href={exploreLink('quick-help')}>Find Help</a>
          <a className="secondary" href={createLink('quick-help')}>Request Help</a></div>
      </section>
    </div>
    <a className="leader-strip" href="#leaderboard"><span><strong>Leaderboard</strong><small>See contributors in your workspace</small></span><Trophy size={18} /></a>
    <section aria-labelledby="dashboard-summary" className="home-section"><h2 id="dashboard-summary">Your activity</h2>
      <div className="dashboard-stats">
        <a href={activityLink('exchange','rings')}><strong>{exchangeReady ? counts.active : '—'}</strong><span>Active Swap Rings</span></a>
        <a href={activityLink('quick-help','requests')}><strong>{help.ready ? counts.open : '—'}</strong><span>Open Quick Help requests</span></a>
        <a href={activityLink('exchange','history')}><strong>{help.ready && exchangeReady ? counts.completed : '—'}</strong><span>Completed activities</span></a>
      </div>
      {(!help.ready || !exchangeReady) && <p className="meta" role="status">{help.readError || exchangeError ? 'Some totals are unavailable.' : 'Loading activity totals…'}</p>}
    </section>
    <section className="home-section" aria-labelledby="continue-heading"><h2 id="continue-heading">Continue your activities</h2>
      {activities.length ? <ActivityLinks items={activities.slice(0,5)} /> : <p className="home-empty">
        {help.ready && exchangeReady ? 'Your ongoing swaps and help requests will appear here.' : 'Activity appears when the services connect.'}</p>}
    </section>
    <section className="home-section" aria-labelledby="recommended-heading"><h2 id="recommended-heading">Recommended opportunities</h2>
      <ul className="dashboard-list">
        {swaps.map(swap => <li key={swap.id}><a href={exploreLink('exchange',swap.id)}><span><strong>{swap.name} offers {swap.skill}</strong>
          <small>{swap.size === 2 ? 'Potential direct swap' : `Potential ${swap.size}-way Swap Ring`}</small></span><ArrowRight size={16} /></a></li>)}
        {helpMatches.map(request => <li key={request.id}><a href={exploreLink('quick-help',request.id)}><span><strong>{request.title}</strong>
          <small>Quick Help · {skillLabel(request.topic)}</small></span><ArrowRight size={16} /></a></li>)}
      </ul>
      {!swaps.length && !helpMatches.length && <p className="home-empty">{help.ready && exchangeReady
        ? 'Add skills in Profile or share your availability to find matching opportunities.'
        : 'Recommendations appear when the services connect.'}</p>}
    </section>
    <section className="home-section"><h2>Quick actions</h2><div className="quick-links">
      <a className="secondary" href={createLink('exchange')}><Orbit size={16} /> Rings</a>
      <a className="secondary" href={createLink('exchange')}>Create Swap</a>
      <a className="secondary" href={createLink('quick-help')}>Request Quick Help</a>
      <a className="secondary" href={activityLink('exchange','rings')}>View active rings</a>
      <a className="secondary" href="#activity">My Activity</a>
      <a className="secondary" href="#leaderboard">Leaderboard</a>
    </div></section>
  </>
}

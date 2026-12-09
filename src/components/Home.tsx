import { ArrowRight, ChevronRight, MessagesSquare, Repeat2, Trophy, Users, Zap } from 'lucide-react'
import { activityLink, createLink, exploreLink } from '../lib/navigation'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import type { ActivityLink, activityCounts } from '../lib/studentActivity'
import type { recommendedSwaps } from '../lib/swapOpportunities'
import { skillLabel } from '../lib/skillExchange'

function attentionTone(href: string) {
  if (href.includes('quick-help')) return 'coral'
  if (href.includes('projects')) return 'teal'
  if (href.includes('community')) return 'pink'
  return 'indigo'
}

export function ActivityLinks({ items }: { items: ActivityLink[] }) {
  return <ul className="dashboard-list">{items.map(item => <li key={item.href}>
    <a href={item.href}><span className={`attention-icon ${attentionTone(item.href)}`} aria-hidden="true">
      {attentionTone(item.href) === 'coral' ? '⚡' : attentionTone(item.href) === 'teal' ? '◈' : attentionTone(item.href) === 'pink' ? '❝' : '∞'}
    </span><span><strong>{item.label}</strong><small>{item.detail}</small></span><ArrowRight size={16} aria-hidden="true" /></a>
  </li>)}</ul>
}

export function Home({ name, counts, activities, attention, swaps, help, exchangeReady, exchangeError }: {
  name: string; counts: ReturnType<typeof activityCounts>; activities: ActivityLink[]; attention: ActivityLink[]
  swaps: ReturnType<typeof recommendedSwaps>; help: QuickHelpConnection; exchangeReady: boolean; exchangeError: string
}) {
  const hour = Number(new Intl.DateTimeFormat('en-GB',{ timeZone: 'Asia/Dhaka', hour: 'numeric', hourCycle: 'h23' }).format())
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const helpMatches = (help.snapshot?.discovery ?? help.snapshot?.requests ?? []).filter(request => request.canClaim).slice(0,3)
  const ready = help.ready && exchangeReady
  return <>
    <section className="home-hero" aria-label="Welcome">
      <h1><span className="hero-hello">{greeting}, {name}</span>What do you want to do today?</h1>
      <div className="hero-stats">
        <a href={activityLink('exchange','rings')}><strong>{exchangeReady ? counts.active : '—'}</strong> Active Swap Rings</a>
        <a href={activityLink('quick-help','requests')}><strong>{help.ready ? counts.open : '—'}</strong> Open help {counts.open === 1 ? 'request' : 'requests'}</a>
        <a href={activityLink('exchange','history')}><strong>{ready ? counts.completed : '—'}</strong> Completed</a>
      </div>
      {!ready && <p className="hero-loading" role="status">{help.readError || exchangeError ? 'Some totals are unavailable.' : 'Loading activity totals…'}</p>}
    </section>
    {attention.length > 0 && <section className="attention-card" aria-labelledby="home-attention">
      <div className="attention-head"><h2 id="home-attention">Needs your attention <span className="attention-count">{attention.length}</span></h2>
        <a className="attention-all" href="#attention">See all</a></div>
      {attention.slice(0,2).map(item => <a className="attention-row" key={item.href} href={item.href}>
        <span className="attention-text"><strong>{item.label}</strong><small>{item.detail}</small></span><ChevronRight size={17} aria-hidden="true" /></a>)}
    </section>}
    <section className="home-section" aria-labelledby="start-here"><h2 id="start-here">Start here</h2>
      <p className="home-helper">Four ways to learn and help on campus</p>
      <div className="service-cards">
        <a className="service-card exchange-card" href={exploreLink('exchange')}><span className="service-icon"><Repeat2 size={20} /></span>
          <h3>Skill Exchange</h3><p>Teach one skill, learn another</p></a>
        <a className="service-card quick-help-card" href={exploreLink('quick-help')}><span className="service-icon"><Zap size={20} /></span>
          <h3>Quick Help</h3><p>Get unstuck on one problem</p></a>
        <a className="service-card projects-card" href={exploreLink('projects')}><span className="service-icon"><Users size={20} /></span>
          <h3>Projects</h3><p>Find teammates for your idea</p></a>
        <a className="service-card community-home-card" href={exploreLink('community')}><span className="service-icon"><MessagesSquare size={20} /></span>
          <h3>Community Board</h3><p>Ask and discuss with campus</p></a>
      </div>
    </section>
    <section className="home-section" aria-labelledby="recommended-heading"><h2 id="recommended-heading">Recommended for you</h2>
      <p className="home-helper">Based on the skills in your profile</p>
      <ul className="dashboard-list surface-list">
        {swaps.map(swap => <li key={swap.id}><a href={exploreLink('exchange',swap.id)}><span><strong>{swap.name} offers {swap.skill}</strong>
          <small>{swap.size === 2 ? 'Potential direct swap' : `Potential ${swap.size}-way Swap Ring`}</small></span><ArrowRight size={16} /></a></li>)}
        {helpMatches.map(request => <li key={request.id}><a href={exploreLink('quick-help',request.id)}><span><strong>{request.title}</strong>
          <small>Quick Help · {skillLabel(request.topic)}</small></span><ArrowRight size={16} /></a></li>)}
      </ul>
      {!swaps.length && !helpMatches.length && <p className="home-empty">{ready
        ? 'Add skills in Profile or share your availability to find matching opportunities.'
        : 'Recommendations appear when the services connect.'}</p>}
    </section>
    <section className="home-section" aria-labelledby="continue-heading"><h2 id="continue-heading">Your activity</h2>
      {activities.length ? <ActivityLinks items={activities.slice(0,5)} /> : <p className="home-empty">
        {ready ? 'Your ongoing swaps and help requests will appear here.' : 'Activity appears when the services connect.'}</p>}
    </section>
    <a className="leader-strip" href="#leaderboard"><span className="leader-icon"><Trophy size={18} /></span>
      <span><strong>Top contributors this week</strong><small>See who helps most on campus</small></span><ChevronRight size={17} aria-hidden="true" /></a>
    <section className="home-section home-quick"><h2>Quick actions</h2><div className="quick-links">
      <a className="secondary" href={createLink('exchange')}>Rings</a>
      <a className="secondary" href={createLink('exchange')}>Create Swap</a>
      <a className="secondary" href={createLink('quick-help')}>Request Quick Help</a>
      <a className="secondary" href={createLink('projects')}>Post a Project</a>
    </div></section>
  </>
}

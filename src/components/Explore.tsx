import { useState } from 'react'
import { activityLink, createLink, exploreLink } from '../lib/navigation'
import { AuthorLine } from './AuthorLine'
import { kinds, skillLabel, swapKindLabel, type Draft, type Intent, type Profile } from '../lib/skillExchange'
import { swapOpportunities } from '../lib/swapOpportunities'
import { ringSection } from '../lib/studentActivity'
import type { Demo } from '../lib/useDemoExchange'

const filters = ['All','Direct Swap','Closes a Ring',...kinds] as const

function SwapDetails({ intent }: { intent: Intent }) {
  return <>
    <div className="card-head"><AuthorLine name={intent.userName} program={intent.userProgram} faculty={intent.userFaculty} />
      <span className="tag">{swapKindLabel(intent.kind)}</span></div>
    <div className="swap-split">
      <p><span>Offers</span><strong>{skillLabel(intent.offerSkill)}</strong></p>
      <p><span>Needs</span><strong>{skillLabel(intent.needSkill)}</strong></p>
    </div>
    <p className="meta">{intent.campusSpot} · {intent.durationMins} min · {intent.slot}</p>
  </>
}

export function ExchangePosts({ demo, profile }: { demo: Demo; profile: Profile }) {
  const own = demo.exchange.intents.filter(intent => intent.userId === profile.id).slice().reverse()
  return <>
    {own.map(intent => {
      const ring = [...demo.exchange.rings].reverse().find(candidate => candidate.members.some(member => member.intentId === intent.id))
      return <article className="surface" key={intent.id}>
      <SwapDetails intent={intent} />
      <p className="meta">{intent.status === 'in_ring' ? 'In a ring' : intent.status}</p>
      {intent.status === 'open' && <button className="secondary" disabled={!demo.writable}
        onClick={() => void demo.dispatch({ type: 'withdraw', intentId: intent.id, userId: profile.id })}>Withdraw request</button>}
      {ring && <a className="secondary panel-link" href={activityLink('exchange',ringSection(ring),ring.id)}>View Swap Ring</a>}
    </article>
    })}
    {!own.length && <section className="surface"><h2>No swap requests yet</h2>
      <a className="action" href={createLink('exchange')}>Post a swap request</a></section>}
  </>
}

export function Explore({ demo, profile, draft, draftId, prefill, item }: {
  demo: Demo; profile: Profile; draft: Draft; draftId: string; prefill: (next: Draft) => void; item?: string
}) {
  const [filter, setFilter] = useState<typeof filters[number]>('All')
  const [offer, setOffer] = useState(draft.offerSkill)
  const cards = swapOpportunities(demo.exchange,profile,offer,draftId).filter(card => {
    if (item) return card.intent.id === item
    if (filter === 'Direct Swap') return card.size === 2
    if (filter === 'Closes a Ring') return card.size >= 3
    return filter === 'All' || card.intent.kind === filter
  })
  return <>
    <div className="chips"><a className="secondary" href={activityLink('exchange','posts')}>My Requests</a></div>
    {item ? <a className="secondary back-link" href={exploreLink('exchange')}>Browse all swaps</a> : <>
      <label>I can offer<input value={offer} maxLength={48} placeholder="Skill you can offer, such as Python" onChange={e => setOffer(e.target.value)} /></label>
      <div className="chips filters" role="group" aria-label="Swap filters">{filters.map(f =>
        <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>
          {f === kinds[0] || f === kinds[1] ? swapKindLabel(f) : f}
        </button>)}
      </div>
    </>}
    {cards.map(({ intent, draft: proposed, size }) => <article className="surface opportunity-card" key={intent.id}>
      <SwapDetails intent={intent} />
      {size > 0 && <p className="meta">{size === 2 ? 'Potential direct swap' : `Could close a ${size}-way Swap Ring`}</p>}
      <button className="secondary" onClick={() => prefill(proposed)}>{size ? 'Close This Loop' : 'Prepare swap'}</button>
    </article>)}
    {!cards.length && <section className="surface"><h2>{item ? 'This swap is no longer open' : filter === 'All' ? 'No open swaps' : 'No matches for this filter'}</h2>
      {!item && (filter === 'All' ? <a className="action" href={createLink('exchange')}>Post a swap request</a>
        : <button className="secondary" onClick={() => setFilter('All')}>Show all requests</button>)}
    </section>}
  </>
}

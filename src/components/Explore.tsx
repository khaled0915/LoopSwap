import { useState } from 'react'
import { activityLink, createLink, exploreLink } from '../lib/navigation'
import { AuthorLine } from './AuthorLine'
import { kinds, skillLabel, swapKindLabel, type Draft, type Intent, type Profile } from '../lib/skillExchange'
import { swapOpportunities } from '../lib/swapOpportunities'
import { canonicalSkill } from '../lib/skillNormalize'
import { ringSection } from '../lib/studentActivity'
import type { Demo } from '../lib/useDemoExchange'

const filters = ['All',...kinds] as const

function SwapDetails({ intent }: { intent: Intent }) {
  return <>
    <div className="card-head"><AuthorLine name={intent.userName} program={intent.userProgram} faculty={intent.userFaculty} university={intent.userUniversity} />
      <span className="tag">{swapKindLabel(intent.kind)}</span></div>
    <div className="skill-chips">
      {(intent.offerSkills ?? [intent.offerSkill]).map(skill => <span className="teach-chip" key={skill}>Teaches: {skillLabel(skill)}</span>)}
      <span className="learn-chip">Wants: {skillLabel(intent.needSkill)}</span>
    </div>
    <p className="meta">{intent.campusSpot} · {intent.durationMins} min · {intent.slot}</p>
  </>
}

export function ExchangePosts({ demo, profile }: { demo: Demo; profile: Profile }) {
  const [confirming, setConfirming] = useState('')
  const own = demo.exchange.intents.filter(intent => intent.userId === profile.id).slice().reverse()
  return <>
    {own.map(intent => {
      const ring = [...demo.exchange.rings].reverse().find(candidate => candidate.members.some(member => member.intentId === intent.id))
      const pending = intent.status === 'in_ring' && ring?.status === 'proposed'
      const sent = pending && ring.members.find(member => member.intentId === intent.id)?.accepted
      return <article className="surface" key={intent.id}>
      <SwapDetails intent={intent} />
      <p className="meta">{sent ? 'Swap request sent — waiting for acceptance' : pending ? 'Swap request received — answer it in the ring' : intent.status === 'in_ring' ? 'In a ring' : intent.status}</p>
      {intent.status === 'open' && <button className="secondary" disabled={!demo.writable}
        onClick={() => void demo.dispatch({ type: 'withdraw', intentId: intent.id, userId: profile.id })}>Withdraw request</button>}
      {sent && (confirming === intent.id ? <div className="chips">
        <button disabled={!demo.writable} onClick={() => void demo.dispatch({ type: 'cancel', ringId: ring.id, userId: profile.id })}>Confirm withdrawal</button>
        <button className="secondary" onClick={() => setConfirming('')}>Keep the request</button>
      </div> : <button className="secondary" disabled={!demo.writable} onClick={() => setConfirming(intent.id)}>Withdraw swap request</button>)}
      {ring && <a className="secondary panel-link" href={activityLink('exchange',ringSection(ring),ring.id)}>View Swap Ring</a>}
    </article>
    })}
    {!own.length && <section className="surface"><h2>No swap requests yet</h2>
      <a className="action" href={createLink('exchange')}>Post a swap request</a></section>}
  </>
}

export function Explore({ demo, profile, draft, prefill, item }: {
  demo: Demo; profile: Profile; draft: Draft; prefill: (next: Draft) => void; item?: string
}) {
  const [filter, setFilter] = useState<typeof filters[number]>('All')
  const [need, setNeed] = useState('')
  const [offer, setOffer] = useState(draft.offerSkill)
  const wanted = canonicalSkill(offer)
  const learning = canonicalSkill(need)
  const cards = swapOpportunities(demo.exchange,profile).filter(card => {
    if (item) return card.intent.id === item
    if (learning && card.intent.offerSkill !== learning) return false
    if (wanted && card.intent.needSkill !== wanted) return false
    return filter === 'All' || card.intent.kind === filter
  })
  return <>
    <div className="chips"><a className="secondary" href={activityLink('exchange','posts')}>My Requests</a></div>
    {item ? <a className="secondary back-link" href={exploreLink('exchange')}>Browse all swaps</a> : <>
      <label>I need help with<input value={need} maxLength={48} placeholder="Search students offering a skill, such as OOP 1" onChange={e => setNeed(e.target.value)} /></label>
      <label>I can help with<input value={offer} maxLength={48} placeholder="Narrow to students who need a skill you can teach" onChange={e => setOffer(e.target.value)} /></label>
      <div className="chips filters" role="group" aria-label="Swap filters">{filters.map(f =>
        <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>
          {f === kinds[0] || f === kinds[1] ? swapKindLabel(f) : f}
        </button>)}
      </div>
    </>}
    <div className="card-grid">{cards.map(({ intent, draft: proposed }) => <article className="surface opportunity-card" key={intent.id}>
      <SwapDetails intent={intent} />
      <button className="action" onClick={() => prefill(proposed)}>Send swap request</button>
    </article>)}</div>
    {!cards.length && <section className="surface"><h2>{item ? 'This swap is no longer open' : filter === 'All' ? 'No open swaps' : 'No matches for this filter'}</h2>
      {!item && (filter === 'All' ? <a className="action" href={createLink('exchange')}>Post a swap request</a>
        : <button className="secondary" onClick={() => setFilter('All')}>Show all requests</button>)}
    </section>}
  </>
}

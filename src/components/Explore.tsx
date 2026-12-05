import { useState } from 'react'
import { previewRing } from '../lib/cycleEngine'
import { defaultDraft, kinds, makePost, skillLabel, swapKindLabel, type Draft, type Profile } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'

const ringFilter = 'Closes a Ring 🔥'
const filters = ['All', ringFilter, ...kinds] as const

export function Explore({ demo, profile, draft, draftId, prefill }: {
  demo: Demo; profile: Profile; draft: Draft; draftId: string; prefill: (next: Draft) => void
}) {
  const [filter, setFilter] = useState<typeof filters[number]>('All')
  const [offer, setOffer] = useState(draft.offerSkill)
  const [myRequests, setMyRequests] = useState(false)
  const cards = demo.exchange.intents.filter(i => myRequests ? i.userId === profile.id : i.status === 'open').map(intent => {
    const proposed = { ...defaultDraft, offerSkill: offer, needSkill: skillLabel(intent.offerSkill),
      kind: intent.kind, slot: intent.slot, campusSpot: intent.campusSpot, durationMins: intent.durationMins }
    const post = makePost(profile, proposed, draftId)
    const ring = !myRequests && post.offerSkill && post.offerSkill !== post.needSkill &&
      previewRing(demo.exchange.intents, post, demo.exchange.busyUserIds)
    const closes = ring && ring.intentIds.includes(intent.id)
    return { intent, proposed, closes }
  }).filter(card => filter === 'All' || myRequests || (filter === ringFilter ? card.closes : card.intent.kind === filter))
  return <>
    <h1>Explore</h1>
    <div className="chips" role="group" aria-label="Skill Exchange views">
      <button aria-pressed={!myRequests} onClick={() => setMyRequests(false)}>Browse swaps</button>
      <button aria-pressed={myRequests} onClick={() => setMyRequests(true)}>My Requests</button>
    </div>
    {!myRequests && <>
      <label>I can offer<input value={offer} maxLength={48} onChange={e => setOffer(e.target.value)} /></label>
      <div className="chips filters" role="group" aria-label="Swap filters">{filters.map(f =>
        <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>
          {f === 'All' || f === ringFilter ? f : swapKindLabel(f)}
        </button>)}
      </div>
    </>}
    {cards.map(({ intent, proposed, closes }) => <article className="surface" key={intent.id}>
      <div className="card-head"><h2>{intent.userName}</h2><span className="tag">{swapKindLabel(intent.kind)}</span></div>
      <p><b>Offers</b> {skillLabel(intent.offerSkill)} · <b>Needs</b> {skillLabel(intent.needSkill)}</p>
      <p className="meta">{intent.campusSpot} · {intent.durationMins} min · {intent.slot}</p>
      {myRequests ? <>
        <p className="meta">{intent.status === 'in_ring' ? 'In a ring' : intent.status}</p>
        {intent.status === 'open' && <button className="secondary" disabled={!demo.writable}
          onClick={() => void demo.dispatch({ type: 'withdraw', intentId: intent.id, userId: profile.id })}>Withdraw request</button>}
      </> : intent.userId !== profile.id && <button className="secondary" onClick={() => prefill(proposed)}>{closes ? 'Close This Loop' : 'Prepare swap'}</button>}
    </article>)}
    {!cards.length && <section className="surface"><h2>{myRequests ? 'No swap requests yet' : filter === 'All' ? 'No open swaps' : 'No matches for this filter'}</h2>
      {filter === 'All' || myRequests ? <a className="action" href="#post">Post a swap request</a>
        : <button className="secondary" onClick={() => setFilter('All')}>Show all requests</button>}
    </section>}
  </>
}

import { useState } from 'react'
import { findSwapRings } from '../lib/cycleEngine'
import { activityLink, exploreLink } from '../lib/navigation'
import type { DemoScenario } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'

export function Engine({ demo, userId }: { demo: Demo; userId: string }) {
  const [message, setMessage] = useState('')
  const { intents, rings } = demo.exchange
  // Replay the active market immediately before reservation so a just-closed cycle stays inspectable.
  const posts = intents.filter(i => i.status === 'open' || i.status === 'in_ring').map(i => ({ ...i, status: 'open' as const }))
  const report = findSwapRings(posts)
  const triple = rings.find(r => r.status === 'proposed' && r.members.length === 3)
  const name = (id: string) => posts.find(i => i.id === id)?.userName ?? id
  async function loadScenario(scenario: DemoScenario) {
    if (!await demo.dispatch({ type: 'reset', scenario })) return
    if (scenario === 'stuck') setMessage('Demo requests restored. Four requests are open.')
    else location.hash = activityLink('exchange','invitations')
  }
  return <>
    <p className="eyebrow">{demo.canRunDemo ? 'Judge controls' : 'Matching engine'}</p><h1>Engine &amp; Demo</h1>
    <p className="intro">{demo.guest && 'On this device · '}{intents.filter(i => i.status === 'open').length} open swap requests</p>
    {demo.canRunDemo && <section className="surface"><h2>Run the demo</h2>
      <p>Load a scenario to replace the demo swaps. To build the three-way ring yourself, reset the demo and post Docker for Figma as Khaled.</p>
      <button className="action" disabled={!demo.writable} onClick={() => void loadScenario('three-way')}>Load 3-Way Swap Ring</button>
      <button className="secondary" disabled={!demo.writable} onClick={() => void loadScenario('direct')}>Load Direct Swap</button>
      <button className="secondary" disabled={!demo.writable} onClick={() => void loadScenario('stuck')}>Reset Demo Requests (0 Direct Matches)</button>
      {triple && <button className="secondary" disabled={!demo.writable} onClick={async () => {
        if (await demo.dispatch({ type: 'simulate', ringId: triple.id, userId })) setMessage('All three members accepted. Ring locked.')
      }}>Simulate 3-Way Lock</button>}
      {demo.guest && <a className="secondary panel-link" href={exploreLink('quick-help')}>Try Quick Help Demo</a>}
      {message && <p role="status">{message}</p>}
    </section>}
    <details className="surface"><summary>Live Algorithm Inspector</summary>
      <p className="meta">Open and reserved requests, before ring reservation.</p>
      <p className="meta">{demo.exchange.counts?.direct ?? report.directMatchCount} students in direct swaps · {demo.exchange.counts?.active ?? report.loopSwapMatchCount} students in Swap Rings</p>
      <h3>Directed adjacency</h3>{posts.length ? <pre>{JSON.stringify(report.adjacencyDebug, null, 2)}</pre> : <p>No active requests to inspect.</p>}
      <h3>Canonical cycles</h3>{report.canonicalCycles.length ? report.canonicalCycles.map(ids =>
        <div key={ids.join(',')}><p>{ids.map(name).join(' → ')} → {name(ids[0])}</p><code>{ids.join(' → ')}</code></div>) : <p>No cycles found.</p>}
      <p className="meta">Search visits paths of up to four students. For n posts and maximum out-degree d, traversal takes O(n × (1 + d⁴)); candidate sorting adds O(c log c) for c cycles.</p>
      <p className="meta">Exchange design draws on Dur &amp; Ünver (2019, Journal of Political Economy) and Bellotti et al. (2014, ACM CHI).</p>
    </details>
  </>
}

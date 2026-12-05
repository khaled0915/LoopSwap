import { useId, useState } from 'react'
import { ArrowRight, Orbit } from 'lucide-react'
import { findSwapRings } from '../lib/cycleEngine'
import { skillLabel, type Intent, type Ring } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'
import { RingCoordination } from './RingCoordination'

function Diagram({ members }: { members: Intent[] }) {
  const [selected, select] = useState(0)
  const arrow = useId().replace(/:/g, '')
  const points = members.map((_, index) => {
    const angle = index * Math.PI * 2 / members.length - Math.PI / 2
    return { x: 148 + 78 * Math.cos(angle), y: 104 + 68 * Math.sin(angle) }
  })
  const current = members[selected]
  return <>
    <svg viewBox="0 0 296 215" role="group" aria-label="Swap ring. Select a student to inspect their handoff.">
      <defs><marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M0 0 10 5 0 10z" fill="#61517e" /></marker></defs>
      {points.map((p, index) => {
        const q = points[(index + 1) % points.length]
        const angle = Math.atan2(q.y - p.y, q.x - p.x)
        const dx = Math.cos(angle), dy = Math.sin(angle)
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2
        const bend = points.length === 2 ? 76 : 37
        const cx = mx + dy * bend, cy = my - dx * bend
        const start = Math.atan2(cy - p.y, cx - p.x), end = Math.atan2(cy - q.y, cx - q.x)
        const label = skillLabel(members[index].offerSkill)
        return <g key={members[index].id}>
          <path d={`M${p.x + 21*Math.cos(start)} ${p.y + 21*Math.sin(start)} Q${cx} ${cy} ${q.x + 23*Math.cos(end)} ${q.y + 23*Math.sin(end)}`}
            fill="none" stroke="#61517e" strokeWidth="2" markerEnd={`url(#${arrow})`} />
          <text className="edge-label" x={mx + dy*(bend/2+10)} y={my - dx*(bend/2+10)}
            >{label.length > 12 ? String(index + 1) : label}</text>
        </g>
      })}
      {points.map((p, i) => <g key={members[i].id} className="node" role="button" tabIndex={0}
        aria-label={'Inspect ' + members[i].userName} aria-pressed={selected === i} onClick={() => select(i)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i) } }}>
        <rect x={p.x - 24} y={p.y - 24} width="48" height="48" fill="transparent" />
        <circle cx={p.x} cy={p.y} r="19" stroke={selected === i ? '#9272bc' : 'none'} strokeWidth="4" />
        <text x={p.x} y={p.y + 5}>{members[i].userName[0]}</text>
        <text className="member-name" x={p.x} y={p.y + 34}>
          {members[i].userName.length > 10 ? 'Member ' + (i + 1) : members[i].userName}
        </text>
      </g>)}
    </svg>
    {members.some(m => skillLabel(m.offerSkill).length > 12) && <ol className="skill-key" aria-label="Diagram skills">
      {members.map((m, i) => skillLabel(m.offerSkill).length > 12 && <li key={m.id} value={i + 1}>{skillLabel(m.offerSkill)}</li>)}
    </ol>}
    <p className="handoff">{current.userName} teaches {skillLabel(current.offerSkill)} to {members[(selected+1)%members.length].userName}.</p>
  </>
}

function RingCard({ ring, demo, userId }: { ring: Ring; demo: Demo; userId: string }) {
  const [confirmCancel,setConfirmCancel] = useState(false)
  const members = ring.members.map(m => demo.exchange.intents.find(i => i.id === m.intentId)!)
  const mine = ring.members.find((_, i) => members[i].userId === userId)
  const accepted = ring.members.filter(m => m.accepted).length
  return <section className="ring-card">
    <div className="card-head"><h2>{members.length}-way Swap Ring</h2><span className="tag">{ring.status}</span></div>
    <Diagram members={members} />
    <h3>{accepted}/{members.length} accepted</h3>
    <ul>{ring.members.map((m, i) => <li className="pair" key={m.intentId}><span>{members[i].userName}</span>
      <span>{m.completed ? 'Help done' : m.accepted ? 'Accepted' : 'Pending'}</span></li>)}</ul>
    {mine && ring.status === 'proposed' && !mine.accepted && <button className="action" disabled={!demo.writable} onClick={() => void demo.dispatch({ type: 'accept', ringId: ring.id, userId })}>Accept My Role in Ring</button>}
    {mine && ring.status === 'locked' && <button className="action" disabled={!demo.writable || mine.completed}
      onClick={() => void demo.dispatch({ type: 'complete', ringId: ring.id, userId })}>{mine.completed ? 'Help marked done' : 'Mark Help Done'}</button>}
    {mine && (ring.status === 'locked' || ring.status === 'proposed') && (confirmCancel ? <div className="coordination-panel">
      <p>Your request will be withdrawn. Other members’ requests return to matching.</p>
      <button className="secondary" disabled={!demo.writable}
        onClick={() => void demo.dispatch({ type: 'cancel', ringId: ring.id, userId })}>Confirm {ring.status === 'locked' ? 'cancellation' : 'decline'}</button>
      <button className="secondary" onClick={() => setConfirmCancel(false)}>Keep my place</button>
    </div> : <button className="secondary" disabled={!demo.writable} onClick={() => setConfirmCancel(true)}>
      {ring.status === 'locked' ? 'Cancel ring' : 'Decline ring'}</button>)}
    {mine && ring.status !== 'proposed' && <RingCoordination key={userId} ring={ring} demo={demo} userId={userId} members={members} />}
  </section>
}

export function Rings({ demo, userId, prepareSwap }: { demo: Demo; userId: string; prepareSwap?: () => void }) {
  const { intents, rings } = demo.exchange
  const direct = demo.exchange.counts?.direct ?? findSwapRings(intents
    .filter(i => i.status === 'open' || i.status === 'in_ring').map(i => ({ ...i, status: 'open' }))).directMatchCount
  const count = demo.exchange.counts?.active ?? rings.filter(r => r.status === 'locked' || r.status === 'proposed')
    .reduce((n, r) => n + r.members.length, 0)
  return <>
    <p className="eyebrow"><Orbit size={14} /> AIUB campus</p><h1>Swap rings</h1>
    <p className="intro">Share a skill with one student and learn from another.</p>
    <div className="stats"><div><strong>{direct}</strong>Students in direct swaps</div>
      <div className={count ? 'matched' : ''}><strong>{count}</strong>Students in Swap Rings</div></div>
    {rings.length === 0 && <section className="ring-card"><h2>Your first ring</h2><p>Post what you can teach and what you want to learn. A ring appears when every member has a match.</p></section>}
    {[...rings].reverse().map(r => <RingCard key={r.id + ':' + userId} ring={r} demo={demo} userId={userId} />)}
    <a className="action" href="#post" onClick={prepareSwap}>Post a swap request <ArrowRight size={18} /></a>
  </>
}

import { useId, useState } from 'react'
import { displayIdentity, shortIdentityLine } from '../lib/authorIdentity'
import { skillLabel, type Intent, type Ring } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'
import { RingCoordination } from './RingCoordination'

const nodeTones = [
  { fill: '#7df5f4', ink: '#005c5b' },
  { fill: '#ff9479', ink: '#621100' },
  { fill: '#c7bfff', ink: '#1e0097' },
  { fill: '#ffb2c4', ink: '#6d0f2e' },
]

function Diagram({ members, userId }: { members: Intent[]; userId: string }) {
  const [selected, select] = useState(0)
  const arrow = useId().replace(/:/g, '')
  const points = members.map((_, index) => {
    const angle = index * Math.PI * 2 / members.length - Math.PI / 2
    return { x: 148 + 82 * Math.cos(angle), y: 104 + 70 * Math.sin(angle) }
  })
  const current = members[selected]
  return <>
    <svg viewBox="0 0 296 215" role="group" aria-label="Swap ring. Select a student to inspect their handoff.">
      <defs><marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M0 0 10 5 0 10z" fill="#4b37f0" /></marker></defs>
      {points.map((p, index) => {
        const q = points[(index + 1) % points.length]
        const angle = Math.atan2(q.y - p.y, q.x - p.x)
        const dx = Math.cos(angle), dy = Math.sin(angle)
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2
        const bend = points.length === 2 ? 76 : 37
        const cx = mx + dy * bend, cy = my - dx * bend
        const start = Math.atan2(cy - p.y, cx - p.x), end = Math.atan2(cy - q.y, cx - q.x)
        const label = skillLabel(members[index].offerSkill)
        const short = label.length > 12 ? String(index + 1) : label
        const lx = mx + dy*(bend/2+10), ly = my - dx*(bend/2+10)
        const w = short.length * 6.4 + 14
        return <g key={members[index].id}>
          <path d={`M${p.x + 21*Math.cos(start)} ${p.y + 21*Math.sin(start)} Q${cx} ${cy} ${q.x + 23*Math.cos(end)} ${q.y + 23*Math.sin(end)}`}
            fill="none" stroke="#4b37f0" strokeWidth="2" strokeLinecap="round" markerEnd={`url(#${arrow})`} />
          <rect className="edge-chip" x={lx - w/2} y={ly - 9} width={w} height={18} rx="9" />
          <text className="edge-label" x={lx} y={ly + 3.5}>{short}</text>
        </g>
      })}
      <circle cx="148" cy="104" r="15" className="loop-hub" />
      <text className="loop-hub-icon" x="148" y="109">{'∞'}</text>
      {points.map((p, i) => {
        const mine = members[i].userId === userId
        const tone = nodeTones[i % nodeTones.length]
        return <g key={members[i].id} className="node" role="button" tabIndex={0}
          aria-label={'Inspect ' + members[i].userName} aria-pressed={selected === i} onClick={() => select(i)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i) } }}>
          <rect x={p.x - 24} y={p.y - 24} width="48" height="48" fill="transparent" />
          <circle cx={p.x} cy={p.y} r="19" fill={mine ? '#4b37f0' : tone.fill}
            stroke={selected === i ? '#4b37f0' : 'none'} strokeWidth="3" />
          <text x={p.x} y={p.y + 5} fill={mine ? '#ffffff' : tone.ink}>{members[i].userName[0]}</text>
          {mine && <><rect className="you-badge" x={p.x + 7} y={p.y + 9} width="26" height="13" rx="6.5" />
            <text className="you-badge-text" x={p.x + 20} y={p.y + 19}>You</text></>}
          <text className="member-name" x={p.x} y={p.y + 36}>
            {members[i].userName.length > 10 ? 'Member ' + (i + 1) : members[i].userName}
          </text>
        </g>
      })}
    </svg>
    {members.some(m => skillLabel(m.offerSkill).length > 12) && <ol className="skill-key" aria-label="Diagram skills">
      {members.map((m, i) => skillLabel(m.offerSkill).length > 12 && <li key={m.id} value={i + 1}>{skillLabel(m.offerSkill)}</li>)}
    </ol>}
    <p className="handoff">{current.userName} teaches {skillLabel(current.offerSkill)} to {members[(selected+1)%members.length].userName}.</p>
    <p className="ring-caption">Each of you teaches one skill and learns another — no money involved.</p>
  </>
}
export function RingCard({ ring, demo, userId }: { ring: Ring; demo: Demo; userId: string }) {
  const [confirmCancel,setConfirmCancel] = useState(false)
  const members = ring.members.map(m => demo.exchange.intents.find(i => i.id === m.intentId)!)
  const mine = ring.members.find((_, i) => members[i].userId === userId)
  const accepted = ring.members.filter(m => m.accepted).length
  return <section className="ring-card">
    <div className="card-head"><h2>{members.length}-way Swap Ring</h2><span className={'tag status-' + ring.status}>{ring.status}</span></div>
    <Diagram members={members} userId={userId} />
    <h3>{accepted}/{members.length} accepted</h3>
    <h3 className="ring-plan-title">The plan</h3>
    <ul className="ring-plan">{ring.members.map((m, i) => {
      const tone = members[i].userId === userId ? { fill: '#4b37f0', ink: '#ffffff' } : nodeTones[i % nodeTones.length]
      return <li key={m.intentId}>
        <span className="ring-plan-avatar" style={{ background: tone.fill, color: tone.ink }} aria-hidden="true">{members[i].userName[0]}</span>
        <span className="ring-plan-text"><strong>{members[i].userName}{members[i].userId === userId ? ' (you)' : ''}</strong>
          <span className="meta member-program">{shortIdentityLine(displayIdentity(members[i].userName,members[i].userProgram,members[i].userFaculty,members[i].userUniversity))}</span>
          <span className="ring-plan-skills">Teaches {skillLabel(members[i].offerSkill)} · Learns {skillLabel(members[i].needSkill)}</span></span>
        <span className={'ring-plan-status ' + (m.completed ? 'done' : m.accepted ? 'confirmed' : 'pending')}>
          {m.completed ? 'Help done' : m.accepted ? 'Confirmed' : 'Awaiting confirm'}</span>
      </li>
    })}</ul>
    {mine && ring.status === 'proposed' && !mine.accepted && <button className="action" disabled={!demo.writable} onClick={() => void demo.dispatch({ type: 'accept', ringId: ring.id, userId })}>Accept My Role in Ring</button>}
    {mine && ring.status === 'locked' && <button className="action" disabled={!demo.writable || mine.completed}
      onClick={() => void demo.dispatch({ type: 'complete', ringId: ring.id, userId })}>{mine.completed ? 'Help marked done' : 'Mark Help Done'}</button>}
    {mine && ring.status === 'locked' && !mine.completed && <p className="ring-caption">Swap completes when every member confirms their part.</p>}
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

import { useState } from 'react'
import { displayIdentity, identityLine } from '../lib/authorIdentity'
import type { HelperRecommendation, QuickHelpSummary } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'

export const compensationLabel = { free: 'Free help', paid: 'Paid help', either: 'Free or paid' } as const

function feeLabel(helper: HelperRecommendation) {
  if (helper.helpMode === 'volunteer') return 'Volunteer'
  if (helper.helpMode === 'paid') return helper.defaultRateBdt ? `Paid · ৳${helper.defaultRateBdt} default` : 'Paid'
  return helper.defaultRateBdt ? 'Free or paid · ৳' + helper.defaultRateBdt + ' default' : 'Free or paid'
}

type Selection = { picked: string[]; toggle: (helperId: string) => void }

function RecommendationRow({ helper, selection }: { helper: HelperRecommendation; selection?: Selection }) {
  const order = selection ? selection.picked.indexOf(helper.id) : -1
  const summary = <span><b>{helper.name}</b><span className="meta"> · {feeLabel(helper)}</span></span>
  return <li>
    {selection ? <label className="check"><input type="checkbox" checked={order >= 0}
      onChange={() => selection.toggle(helper.id)} />{summary}
      {order >= 0 && <span className="queue-order" aria-label={`priority ${order + 1}`}>{order + 1}</span>}</label> : summary}
    <p className="meta">{identityLine(displayIdentity(helper.name,helper.program,helper.faculty))}</p>
    <p className="meta">{helper.reasons.join(' · ')}</p>
    {helper.explanation && <p className="meta ai-explanation">{helper.explanation}</p>}
  </li>
}

export function HelperRecommendations({ recommendations, selection }: {
  recommendations: HelperRecommendation[]; selection?: Selection
}) {
  const best = recommendations.filter(helper => helper.tier === 'best')
  const related = recommendations.filter(helper => helper.tier !== 'best')
  if (!recommendations.length) return <p>No helpers match this topic and time yet.</p>
  return <>
    {!!best.length && <>
      <h3>Best matches</h3>
      <ul className="help-list">{best.map(helper => <RecommendationRow key={helper.id} helper={helper} selection={selection} />)}</ul>
    </>}
    {!!related.length && <>
      <h3>{best.length ? 'Other relevant helpers' : 'Relevant helpers'}</h3>
      <ul className="help-list">{related.map(helper => <RecommendationRow key={helper.id} helper={helper} selection={selection} />)}</ul>
    </>}
  </>
}

// Community fallback workflow: the student OFFERS help rather than claiming. Volunteer or
// paid with a proposed fee, then the requester reviews offers and picks one helper.
export function OfferControl({ request, connection }: { request: QuickHelpSummary; connection: QuickHelpConnection }) {
  const [editing,setEditing] = useState(false)
  const [fee,setFee] = useState('')
  const paid = request.compensation !== 'free'
  if (!paid) return <button className="action" disabled={!connection.writable} onClick={() =>
    void connection.dispatch({ type: 'offerHelp', helpRequestId: request.id, proposedFeeBdt: null })
  }>Offer volunteer help</button>
  if (!editing) return <>
    <button className="action" disabled={!connection.writable} onClick={() => setEditing(true)}>Offer help</button>
    {request.compensation === 'paid' && <p className="meta">This is a paid request. You will propose your session fee.</p>}
  </>
  async function submit() {
    const value = fee.trim() ? Number(fee) : null
    if (fee.trim() && (!Number.isInteger(value) || value! < 1 || value! > 100000)) return
    if (request.compensation === 'paid' && value === null) return
    await connection.dispatch({ type: 'offerHelp', helpRequestId: request.id, proposedFeeBdt: value })
  }
  return <form className="coordination-panel" onSubmit={e => { e.preventDefault(); void submit() }}>
    <h3>Offer to help</h3>
    <p className="meta">{request.compensation === 'paid'
      ? 'Propose a fee for this session in BDT.'
      : 'Propose a fee, or leave empty to help as a volunteer.'}
    {request.maxBudgetBdt !== null && ` The requester’s maximum budget is ৳${request.maxBudgetBdt}.`}
    {' '}The requester reviews every offer and picks one helper.</p>
    <label>Proposed fee in BDT{request.compensation === 'either' && ' (optional)'}
      <input inputMode="numeric" pattern="[0-9]*" maxLength={6} value={fee} onChange={e => setFee(e.target.value)}
        placeholder="150" required={request.compensation === 'paid'} /></label>
    <button className="action" disabled={!connection.writable}>
      {request.compensation === 'either' && !fee.trim() ? 'Offer volunteer help' : 'Offer help with fee proposal'}</button>
    <button className="secondary" type="button" onClick={() => setEditing(false)}>Cancel</button>
    <p className="meta">LoopSwap does not process payments. Students arrange payments directly between themselves.</p>
  </form>
}

export function ClaimControl({ request, connection, claim, invited = false }: {
  request: QuickHelpSummary; connection: QuickHelpConnection; claim: () => void; invited?: boolean
}) {
  const [editing,setEditing] = useState(false)
  const [fee,setFee] = useState('')
  const paid = request.compensation !== 'free'
  const verb = invited ? 'Accept' : 'Claim'
  if (!paid) return <button className="action" disabled={!connection.writable} onClick={async () => {
    if (await connection.dispatch({ type: 'claimRequest', helpRequestId: request.id, proposedFeeBdt: null })) claim()
  }}>{verb} request</button>
  if (!editing) return <>
    <button className="action" disabled={!connection.writable} onClick={() => setEditing(true)}>{verb} request</button>
    {request.compensation === 'paid' && <p className="meta">This is a paid request. You will propose your session fee.</p>}
  </>
  async function submit() {
    const value = fee.trim() ? Number(fee) : null
    if (fee.trim() && (!Number.isInteger(value) || value! < 1 || value! > 100000)) return
    if (request.compensation === 'paid' && value === null) return
    if (await connection.dispatch({ type: 'claimRequest', helpRequestId: request.id, proposedFeeBdt: value })) claim()
  }
  return <form className="coordination-panel" onSubmit={e => { e.preventDefault(); void submit() }}>
    <h3>Your session fee</h3>
    <p className="meta">{request.compensation === 'paid'
      ? 'Propose a fee for this session in BDT.'
      : 'Propose a fee, or leave empty to help as a volunteer.'}
    {request.maxBudgetBdt !== null && ` The requester’s maximum budget is ৳${request.maxBudgetBdt}.`}</p>
    <label>Proposed fee in BDT{request.compensation === 'either' && ' (optional)'}
      <input inputMode="numeric" pattern="[0-9]*" maxLength={6} value={fee} onChange={e => setFee(e.target.value)}
        placeholder="150" required={request.compensation === 'paid'} /></label>
    <button className="action" disabled={!connection.writable}>
      {request.compensation === 'either' && !fee.trim() ? verb + ' as volunteer' : verb + ' with fee proposal'}</button>
    <button className="secondary" type="button" onClick={() => setEditing(false)}>Cancel</button>
    <p className="meta">LoopSwap does not process payments. Students arrange payments directly between themselves.</p>
  </form>
}

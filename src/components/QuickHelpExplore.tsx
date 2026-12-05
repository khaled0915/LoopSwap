import { useState } from 'react'
import { X } from 'lucide-react'
import { formatDhaka } from '../lib/dhakaTime'
import type { QuickHelpRequestView } from '../lib/quickHelpContract'
import { skillLabel } from '../lib/skillExchange'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { QuickHelpAvailabilityForm } from './QuickHelpForms'
import { QuickHelpArchive, QuickHelpSessionPanel, quickHelpSessionLabels } from './QuickHelpSessionPanel'

const statusLabel: Record<QuickHelpRequestView['status'], string> = {
  open: 'Open', claimed: 'Awaiting requester approval', accepted: 'Helper accepted', expired: 'Expired',
  resolved: 'Resolved', cancelled: 'Cancelled',
}

export function QuickHelpFeedback({ connection }: { connection: QuickHelpConnection }) {
  return <>
    {connection.readError && <section className="notice" role="alert">
      <h2>Couldn’t load Quick Help</h2><p>{connection.readError}</p>
      <button className="secondary" onClick={connection.retry}>Reconnect Quick Help</button>
    </section>}
    {connection.error && <div className="error-toast">
      <p role="alert">{connection.error}</p>
      <button aria-label="Dismiss Quick Help error" onClick={connection.dismiss}><X size={18} /></button>
    </div>}
  </>
}

function RequestCard({ request, connection, userId, claimed, guest }: {
  request: QuickHelpRequestView; connection: QuickHelpConnection; userId: string; claimed: () => void; guest: boolean
}) {
  const own = request.requesterId === userId
  const [confirmCancel,setConfirmCancel] = useState(false)
  const { claim, session } = request
  const target = { helpRequestId: request.id }
  const status = statusLabel[request.status]
  const label = session ? quickHelpSessionLabels[session.status] : request.relayed && request.status === 'open' ? 'Relayed · Open' : status
  return <article className="surface help-card">
    <div className="card-head"><h2>{request.title}</h2><span className="tag">{label}</span></div>
    <p className="meta">{request.requesterName} · {skillLabel(request.topic)}{request.courseCode && ' · ' + request.courseCode}</p>
    <p className="meta">{request.durationMins} min · {request.meetingMode === 'online' ? 'Online' : 'On campus'}
      {request.urgency === 'urgent' && ' · Urgent'}</p>
    <p className="meta">{formatDhaka(request.availableFrom)} – {formatDhaka(request.availableUntil)} Dhaka time</p>
    {request.description && <p className="help-description">{request.description}</p>}
    {request.handoffNote && <div className="coordination-panel">
      <h3>Latest handoff note</h3><p className="help-description">{request.handoffNote}</p>
    </div>}
    {own && request.status === 'open' && <>
      <h3>Suggested helpers</h3>
      {request.recommendations.length ? <ul className="help-list">{request.recommendations.map(helper => <li key={helper.id}>
        <b>{helper.name}</b><p className="meta">{helper.reasons.join(' · ')}</p>
      </li>)}</ul> : <p>No helpers match this topic and time yet.</p>}
    </>}
    {request.canClaim && <button className="action" disabled={!connection.writable}
      onClick={async () => { if (await connection.dispatch({ ...target, type: 'claimRequest' })) claimed() }}>Claim request</button>}
    {claim && <p>Helper <b>{claim.helperName}</b></p>}
    {claim?.status === 'pending' && own && <>
      <button className="action" disabled={!connection.writable || request.status === 'expired'}
        onClick={() => void connection.dispatch({ ...target, type: 'acceptClaim', claimId: claim.id })}>Accept helper</button>
      <button className="secondary" disabled={!connection.writable}
        onClick={() => void connection.dispatch({ ...target, type: 'declineClaim', claimId: claim.id })}>Decline claim</button>
    </>}
    {session && claim && <details open={session.status !== 'resolved'}>
      <summary>{session.status === 'resolved' ? 'View completed session' : 'Open help session'}</summary>
      <QuickHelpSessionPanel key={claim.id} request={{ ...request, session, claim }} connection={connection} userId={userId} guest={guest} />
    </details>}
    {!!request.pastSessions.length && <div className="coordination-panel">
      <h3>Previous sessions</h3>
      {request.pastSessions.map(record => <QuickHelpArchive key={record.claimId} record={record}
        requesterId={request.requesterId} requesterName={request.requesterName} />)}
    </div>}
    {own && request.status !== 'resolved' && request.status !== 'cancelled' && (
      confirmCancel ? <div className="notice">
        <p>Close this request and keep its session history?</p>
        <button className="secondary" disabled={!connection.writable} onClick={() => void connection.dispatch({
          ...target, type: 'cancelRequest',
        })}>Confirm cancellation</button>
        <button className="secondary" onClick={() => setConfirmCancel(false)}>Keep request open</button>
      </div> : <button className="secondary" disabled={!connection.writable} onClick={() => setConfirmCancel(true)}>Cancel request</button>
    )}
  </article>
}

export function QuickHelpExplore({ connection, userId, guest = false }: { connection: QuickHelpConnection; userId: string; guest?: boolean }) {
  const [view,setView] = useState<'activity' | 'find'>('activity')
  const activity = view === 'activity'
  const requests = connection.snapshot?.requests.filter(request => activity
    ? request.requesterId === userId || request.claim?.helperId === userId || request.pastSessions.length > 0
    : request.canClaim) ?? []
  return <>
    <h1>Quick Help</h1>
    <div className="chips" role="group" aria-label="Quick Help views">
      <button aria-pressed={activity} onClick={() => setView('activity')}>My activity</button>
      <button aria-pressed={!activity} onClick={() => setView('find')}>Find requests</button>
    </div>
    {!activity && <details className="surface">
      <summary>Offer help</summary><p>Add a topic and a time window to see requests you can claim.</p>
      <QuickHelpAvailabilityForm connection={connection} />
      {!!connection.snapshot?.availability.length && <ul className="help-list">
        {connection.snapshot.availability.map(item => <li key={item.topic + ':' + item.meetingMode} className="meta">
          {skillLabel(item.topic)} · {item.meetingMode === 'online' ? 'Online' : 'On campus'} · Until {formatDhaka(item.availableUntil)}
        </li>)}
      </ul>}
    </details>}
    {requests.map(request => <RequestCard key={request.id} request={request} connection={connection} userId={userId} guest={guest}
      claimed={() => setView('activity')} />)}
    {!requests.length && <section className="surface">
      <h2>{activity ? 'No Quick Help activity yet' : 'No matching requests'}</h2>
      {activity ? <a className="action" href="#post">Ask for Quick Help</a> :
        <p>Set your availability for a topic or check again later.</p>}
    </section>}
  </>
}

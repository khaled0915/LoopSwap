import { useState } from 'react'
import { X } from 'lucide-react'
import { formatDhaka } from '../lib/dhakaTime'
import type { QuickHelpRequestView } from '../lib/quickHelpContract'
import { skillLabel } from '../lib/skillExchange'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { QuickHelpAvailabilityForm } from './QuickHelpForms'
import { QuickHelpSessionPanel, quickHelpSessionLabels } from './QuickHelpSessionPanel'

const statusLabel: Record<QuickHelpRequestView['status'], string> = {
  open: 'Open', claimed: 'Awaiting requester approval', accepted: 'Helper accepted', expired: 'Expired', resolved: 'Resolved',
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

function RequestCard({ request, connection, userId, claimed }: {
  request: QuickHelpRequestView; connection: QuickHelpConnection; userId: string; claimed: () => void
}) {
  const own = request.requesterId === userId
  const { claim, session } = request
  const target = { helpRequestId: request.id }
  const label = session ? quickHelpSessionLabels[session.status] : statusLabel[request.status]
  return <article className="surface help-card">
    <div className="card-head"><h2>{request.title}</h2><span className="tag">{label}</span></div>
    <p className="meta">{request.requesterName} · {skillLabel(request.topic)}{request.courseCode && ' · ' + request.courseCode}</p>
    <p className="meta">{request.durationMins} min · {request.meetingMode === 'online' ? 'Online' : 'On campus'}
      {request.urgency === 'urgent' && ' · Urgent'}</p>
    <p className="meta">{formatDhaka(request.availableFrom)} – {formatDhaka(request.availableUntil)} Dhaka time</p>
    {request.description && <p className="help-description">{request.description}</p>}
    {own && request.status === 'open' && <>
      <h3>Suggested helpers</h3>
      {request.recommendations.length ? <ul className="help-list">{request.recommendations.map(helper => <li key={helper.id}>
        <b>{helper.name}</b><p className="meta">{helper.reasons.join(' · ')}</p>
      </li>)}</ul> : <p>No helpers match this topic and time yet.</p>}
    </>}
    {!own && request.status === 'open' && <button className="action" disabled={!connection.writable}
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
      <QuickHelpSessionPanel key={claim.id} request={{ ...request, session, claim }} connection={connection} userId={userId} />
    </details>}
  </article>
}

export function QuickHelpExplore({ connection, userId }: { connection: QuickHelpConnection; userId: string }) {
  const [view,setView] = useState<'activity' | 'find'>('activity')
  const activity = view === 'activity'
  const requests = connection.snapshot?.requests.filter(request => activity
    ? request.requesterId === userId || request.claim?.helperId === userId
    : request.requesterId !== userId && request.status === 'open') ?? []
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
    {requests.map(request => <RequestCard key={request.id} request={request} connection={connection} userId={userId}
      claimed={() => setView('activity')} />)}
    {!requests.length && <section className="surface">
      <h2>{activity ? 'No Quick Help activity yet' : 'No matching requests'}</h2>
      {activity ? <a className="action" href="#post">Ask for Quick Help</a> :
        <p>Set your availability for a topic or check again later.</p>}
    </section>}
  </>
}

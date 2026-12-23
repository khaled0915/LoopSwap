import { useState } from 'react'
import { Clock, X, Zap } from 'lucide-react'
import { displayIdentity, identityLine, shortIdentityLine } from '../lib/authorIdentity'
import { formatDhaka } from '../lib/dhakaTime'
import { activityLink, exploreLink } from '../lib/navigation'
import type { QuickHelpAvailability, QuickHelpRequestView, QuickHelpSummary } from '../lib/quickHelpContract'
import { skillLabel } from '../lib/skillExchange'
import { initials } from '../lib/profileDetails'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { AuthorLine } from './AuthorLine'
import { QuickHelpAvailabilityForm } from './QuickHelpForms'
import { InvitationResponse, InviteHelpers, awaitsInvitedHelper, invitedToHelp } from './QuickHelpInvitations'
import { ClaimControl, OfferControl, compensationLabel } from './QuickHelpMatching'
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

function HelpDetails({ request }: { request: QuickHelpSummary }) {
  return <>
    <p><b>{skillLabel(request.topic)}</b>{request.courseCode && ' · ' + request.courseCode}</p>
    <AuthorLine name={request.requesterName} program={request.requesterProgram} faculty={request.requesterFaculty} university={request.requesterUniversity} />
    <p className="meta">{request.durationMins} min · {request.meetingMode === 'online' ? 'Online' : 'On campus'}
      {' · ' + compensationLabel[request.compensation]}{request.maxBudgetBdt !== null && ` · budget ৳${request.maxBudgetBdt}`}</p>
    <p className="meta">{formatDhaka(request.availableFrom)} – {formatDhaka(request.availableUntil)} Dhaka time</p>
  </>
}

export function RequestCard({ request, connection, userId, guest, historyOnly = false }: {
  request: QuickHelpRequestView; connection: QuickHelpConnection; userId: string; guest: boolean; historyOnly?: boolean
}) {
  if (historyOnly) return <article className="surface help-card"><h2>{request.title}</h2>
    {request.pastSessions.map(record => <QuickHelpArchive key={record.claimId} record={record}
      requesterId={request.requesterId} requesterName={request.requesterName} />)}
  </article>
  return <PersonalHelpCard request={request} connection={connection} userId={userId} guest={guest} />
}

function PersonalHelpCard({ request, connection, userId, guest }: {
  request: QuickHelpRequestView; connection: QuickHelpConnection; userId: string; guest: boolean
}) {
  const own = request.requesterId === userId
  const [confirmCancel,setConfirmCancel] = useState(false)
  const { claim, session } = request
  const target = { helpRequestId: request.id }
  const status = statusLabel[request.status]
  const invited = !own && !claim && invitedToHelp(request)
  const label = session ? quickHelpSessionLabels[session.status] : request.status !== 'open' ? status
    : invited ? 'Invited' : own && awaitsInvitedHelper(request) ? 'Invitation sent' : request.relayed ? 'Relayed · Open' : status
  return <article className="surface help-card">
    <div className="card-head"><h2>{request.title}</h2><span className={'tag status-' + (session?.status ?? request.status)}>{label}</span></div>
    <HelpDetails request={request} />
    {request.description && <p className="help-description">{request.description}</p>}
    {request.handoffNote && <div className="coordination-panel">
      <h3>Latest handoff note</h3><p className="help-description">{request.handoffNote}</p>
    </div>}
    {own && (request.status === 'open' || request.status === 'claimed') && <InviteHelpers request={request} connection={connection} />}
    {own && !!request.offers?.length && <div className="coordination-panel">
      <h3>Community offers</h3>
      {request.offers.map(offer => <div key={offer.studentId} className="offer-row">
        <p><b>{offer.studentName}</b>
          <span className="meta"> · {identityLine(displayIdentity(offer.studentName,offer.studentProgram,offer.studentFaculty,offer.studentUniversity))}</span></p>
        {!!offer.studentSkills.length && <p className="meta">Skills: {offer.studentSkills.join(', ')}</p>}
        <p className="meta">{offer.proposedFeeBdt === null ? 'Volunteer help — no fee' : `Paid help — proposed fee ৳${offer.proposedFeeBdt}`}</p>
        {offer.status === 'pending' && request.status === 'open' && <>
          <button className="action" disabled={!connection.writable} onClick={() => void connection.dispatch({
            type: 'acceptOffer', helpRequestId: request.id, studentId: offer.studentId })}>Accept offer</button>
          <button className="secondary" disabled={!connection.writable} onClick={() => void connection.dispatch({
            type: 'rejectOffer', helpRequestId: request.id, studentId: offer.studentId })}>Reject</button>
        </>}
        {offer.status !== 'pending' && <p className="meta">{offer.status === 'accepted' ? 'Accepted'
          : offer.status === 'rejected' ? 'Rejected' : 'No longer open'}</p>}
      </div>)}
    </div>}
    {invited && <InvitationResponse request={request} connection={connection} />}
    {claim && <p>Helper <b>{claim.helperName}</b>
      <span className="meta"> · {identityLine(displayIdentity(claim.helperName,claim.helperProgram,claim.helperFaculty,claim.helperUniversity))}</span></p>}
    {claim?.proposedFeeBdt !== null && claim?.proposedFeeBdt !== undefined && claim.status === 'pending' &&
      <p>Proposed session fee: <b>৳{claim.proposedFeeBdt} BDT</b></p>}
    {claim?.status === 'pending' && own && claim.proposedFeeBdt === null &&
      <p className="meta">Volunteer help — no fee.</p>}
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

const filters = ['All Requests','My Courses','Urgent','Available Now'] as const
const showHelping = (requestId: string) => { location.hash = activityLink('quick-help','helping',requestId) }

export function QuickHelpExplore({ connection, courses, item, guest }: {
  connection: QuickHelpConnection; courses: string[]; item?: string; guest: boolean
}) {
  const [filter,setFilter] = useState<typeof filters[number]>('All Requests')
  const [course,setCourse] = useState('')
  const [topic,setTopic] = useState('')
  const [editingHelp,setEditingHelp] = useState<QuickHelpAvailability | null>(null)
  const [savedNotice,setSavedNotice] = useState(false)
  const snapshot = connection.snapshot
  const now = Date.now()
  const requests = (snapshot?.discovery ?? snapshot?.requests.filter(request => request.canClaim) ?? [])
    .filter(request => Date.parse(request.availableUntil) - Math.max(now,Date.parse(request.availableFrom)) >= request.durationMins * 60_000)
    .filter(request => {
      if (item) return request.id === item
      if (course.trim() && !request.courseCode?.toLowerCase().includes(course.trim().toLowerCase())) return false
      if (topic.trim() && !request.topic.toLowerCase().includes(topic.trim().toLowerCase())) return false
      if (filter === 'My Courses') return !!request.courseCode && courses.includes(request.courseCode.toUpperCase())
      if (filter === 'Urgent') return request.urgency === 'urgent'
      if (filter === 'Available Now') return Date.parse(request.availableFrom) <= now
      return true
    })
  return <>
    <details className="surface">
      <summary>Offer help</summary><p>Add a topic and a time window so students can invite you to matching requests.</p>
      <QuickHelpAvailabilityForm key={editingHelp ? editingHelp.topic + ':' + editingHelp.meetingMode : 'new'}
        connection={connection} editing={editingHelp}
        done={saved => { setEditingHelp(null); if (saved) setSavedNotice(true) }} />
      {savedNotice && !editingHelp && <p role="status">Availability saved.</p>}
      {!!snapshot?.availability.length && <ul className="help-list">
        {snapshot.availability.map(item => <li key={item.topic + ':' + item.meetingMode} className="meta">
          {skillLabel(item.topic)}{item.helpMode !== 'volunteer' ? ` · ${item.helpMode === 'paid' ? 'Paid' : 'Free or paid'}${item.defaultRateBdt ? ' ৳' + item.defaultRateBdt : ''}` : ' · Volunteer'} · {item.meetingMode === 'online' ? 'Online' : 'On campus'} · Until {formatDhaka(item.availableUntil)}
          {item.description && <span className="availability-note"> · {item.description}</span>}
          {' '}<button className="inline-action" onClick={() => { setSavedNotice(false); setEditingHelp(item) }}>Edit</button>
        </li>)}
      </ul>}
    </details>
    {item ? <a className="secondary back-link" href={exploreLink('quick-help')}>Browse all help requests</a> : <>
      <section className="qh-privacy">
        <span className="qh-privacy-icon" aria-hidden="true"><Zap size={18} /></span>
        <div>
          <h2>Quick Help is private</h2>
          <p>You only see requests you were invited to or that match your helper availability.
            Post your own problem and we rank the best helpers for you.</p>
        </div>
      </section>
      <div className="form-grid">
        <label>Filter by course<input value={course} onChange={e => setCourse(e.target.value)} maxLength={24} /></label>
        <label>Filter by topic<input value={topic} placeholder="Search a topic, such as SQL" onChange={e => setTopic(e.target.value)} maxLength={48} /></label>
      </div>
      <div className="chips" role="group" aria-label="Quick Help filters">{filters.map(value =>
        <button key={value} aria-pressed={value === filter} onClick={() => setFilter(value)}>{value}</button>)}</div>
    </>}
    {!item && !!requests.length && <div className="qh-for-you">
      <h2>Requests for you</h2><span className="qh-count">{requests.length}</span>
    </div>}
    <div className="card-grid">{requests.map(request => <article key={request.id} className="surface help-card opportunity-card">
      <div className="qh-top">
        <span className="qh-tile" aria-hidden="true"><Zap size={19} /></span>
        <div className="qh-heading">
          <div className="qh-chiprow">
            <span className="qh-topic">{skillLabel(request.topic)}</span>
            {request.courseCode && <span className="qh-course">{request.courseCode}</span>}
            {request.urgency === 'urgent' && <span className="qh-urgent">Urgent</span>}
            {invitedToHelp(request) && <span className="qh-invited">Invited</span>}
          </div>
          <h2>{request.title}</h2>
        </div>
      </div>
      <div className="qh-chips">
        <span><Clock size={12} aria-hidden="true" />{request.durationMins} min</span>
        <span>{request.meetingMode === 'online' ? 'Online' : 'On campus'}</span>
        <span>{compensationLabel[request.compensation]}</span>
      </div>
      <p className="qh-window">{formatDhaka(request.availableFrom)} – {formatDhaka(request.availableUntil)} Dhaka time
        {request.maxBudgetBdt !== null && ` · budget ৳${request.maxBudgetBdt}`}</p>
      <p className="qh-asker"><span className="mini-avatar" aria-hidden="true">{initials(request.requesterName)}</span>
        <span>{request.requesterName} asks · {shortIdentityLine(displayIdentity(request.requesterName,request.requesterProgram,request.requesterFaculty,request.requesterUniversity))}</span></p>
      {invitedToHelp(request) ? <InvitationResponse request={request} connection={connection} accepted={() => showHelping(request.id)} />
        : request.canClaim ? <ClaimControl request={request} connection={connection} claim={() => showHelping(request.id)} />
          : request.myOffer ? <p className="meta">{request.myOffer.status === 'pending'
              ? `Your ${request.myOffer.proposedFeeBdt === null ? 'volunteer' : '৳' + request.myOffer.proposedFeeBdt} offer is waiting for the requester.`
              : request.myOffer.status === 'accepted' ? 'The requester accepted your offer.'
              : request.myOffer.status === 'rejected' ? 'The requester chose another helper.'
              : 'This request is no longer open.'}</p>
            : request.canOffer ? <OfferControl request={request} connection={connection} />
              : <p className="meta">Your current helper availability does not qualify for this request.</p>}
    </article>)}</div>
    {!requests.length && <section className="surface">
      <h2>{item ? 'This request is no longer available' : 'No help invitations right now'}</h2>
      {filter === 'My Courses' && !courses.length ? guest
        ? <p>Add a course when declaring your helper availability above.</p>
        : <a className="secondary panel-link" href="#profile">Add courses in Profile</a>
        : !item && <p>Requests reach you when a requester picks you as a helper. Add your availability above so they can find you.</p>}
    </section>}
  </>
}

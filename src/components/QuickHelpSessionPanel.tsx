import { useState } from 'react'
import { displayIdentity, shortIdentityLine } from '../lib/authorIdentity'
import { formatDhaka, toDhakaInput } from '../lib/dhakaTime'
import type { QuickHelpEvent, QuickHelpPastSession, QuickHelpRequestView, QuickHelpSession } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { ChatPanel, MeetupForm, MeetupTime } from './CoordinationFields'

export const quickHelpSessionLabels: Record<QuickHelpSession['status'], string> = {
  awaiting_meetup: 'Arrange a meetup',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  help_provided: 'Waiting for requester confirmation',
  resolved: 'Resolved',
  relayed: 'Relayed',
  cancelled: 'Cancelled',
}

const eventLabel: Record<QuickHelpEvent, string> = {
  created: 'Request posted', claimed: 'Helper claimed the request', accepted: 'Requester accepted the helper',
  declined: 'Requester declined the claim', meetup_proposed: 'Meetup proposed', scheduled: 'Meetup confirmed',
  started: 'Session started', help_provided: 'Helper marked assistance provided', needs_more_help: 'Requester asked for more help',
  resolved: 'Requester confirmed resolution',
  relayed: 'Helper handed off the request',
  cancelled: 'Requester cancelled the request',
  fee_revision_proposed: 'Fee revision proposed, BDT',
  fee_revision_confirmed: 'Fee revision confirmed, BDT',
  fee_revision_declined: 'Fee revision declined, BDT',
}

function SessionHistory({ session }: { session: QuickHelpSession }) {
  return <details className="coordination-panel"><summary>Session history</summary>
    <ol className="chat-list">{session.history.map(event => <li key={event.id}>
      {eventLabel[event.type]} <time dateTime={event.at}>{formatDhaka(event.at)}</time>
      {event.note && <p>{event.note}</p>}
    </li>)}</ol>
  </details>
}

function RelayForm({ relay, writable }: { relay: (note: string) => Promise<boolean>; writable: boolean }) {
  const [editing,setEditing] = useState(false)
  const [note,setNote] = useState('')
  if (!editing) return <button className="secondary" disabled={!writable} onClick={() => setEditing(true)}>Relay to another helper</button>
  return <form className="coordination-panel" onSubmit={async e => {
    e.preventDefault()
    if (await relay(note)) { setNote(''); setEditing(false) }
  }}>
    <h3>Hand off this request</h3>
    <p className="meta">Share what you tried and what the next helper should check. The requester can read your note. Chat stays with this session’s participants.</p>
    <label>Handoff note<textarea required maxLength={600} rows={3} value={note} onChange={e => setNote(e.target.value)} /></label>
    <button className="action" disabled={!writable || !note.trim()}>Send handoff and release</button>
    <button className="secondary" type="button" onClick={() => setEditing(false)}>Keep helping</button>
  </form>
}

export function QuickHelpArchive({ record, requesterId, requesterName }: {
  record: QuickHelpPastSession; requesterId: string; requesterName: string
}) {
  const { session, helperName } = record
  return <details className="coordination-panel">
    <summary>{quickHelpSessionLabels[session.status]} session with {helperName} · {shortIdentityLine(displayIdentity(helperName,record.helperProgram,record.helperFaculty,record.helperUniversity))}</summary>
    {session.meetup && <MeetupTime meetup={session.meetup} memberCount={2} />}
    <ChatPanel title="Previous session chat" messages={session.messages} writable={false}
      name={id => id === requesterId ? requesterName : helperName} />
    <SessionHistory session={session} />
  </details>
}

function FeePanel({ request, connection, userId }: {
  request: QuickHelpRequestView & { claim: NonNullable<QuickHelpRequestView['claim']> }
  connection: QuickHelpConnection; userId: string
}) {
  const [editing,setEditing] = useState(false)
  const [fee,setFee] = useState('')
  const { claim } = request
  if (claim.agreedFeeBdt === null) return null
  const target = { helpRequestId: request.id, claimId: claim.id }
  const pending = claim.feeRevisionBdt !== null
  const mine = pending && claim.feeRevisionBy === userId
  return <div className="coordination-panel">
    <h3>Session fee</h3>
    <p><b>৳{claim.agreedFeeBdt} BDT</b> agreed{claim.feeAgreedAt && ' · ' + formatDhaka(claim.feeAgreedAt)}</p>
    <p className="meta">LoopSwap does not process payments. Students arrange payments directly between themselves.</p>
    {pending && <p className="meta">{mine ? 'You proposed' : 'The other student proposed'} a revised fee of
      <b> ৳{claim.feeRevisionBdt} BDT</b>{mine ? ' — waiting for confirmation.' : '.'}</p>}
    {pending && !mine && <>
      <button className="action" disabled={!connection.writable}
        onClick={() => void connection.dispatch({ ...target, type: 'confirmFeeRevision' })}>Confirm revised fee</button>
      <button className="secondary" disabled={!connection.writable}
        onClick={() => void connection.dispatch({ ...target, type: 'declineFeeRevision' })}>Decline revision</button>
    </>}
    {!pending && !editing && request.session?.status !== 'resolved' && <button className="secondary" disabled={!connection.writable}
      onClick={() => setEditing(true)}>Propose fee revision</button>}
    {editing && <form onSubmit={async e => {
      e.preventDefault()
      const value = Number(fee)
      if (!Number.isInteger(value) || value < 1 || value > 100000) return
      if (await connection.dispatch({ ...target, type: 'proposeFeeRevision', feeBdt: value })) { setEditing(false); setFee('') }
    }}>
      <label>Revised session fee in BDT<input inputMode="numeric" pattern="[0-9]*" maxLength={6} required
        value={fee} onChange={e => setFee(e.target.value)} /></label>
      <button className="action" disabled={!connection.writable}>Send revision for confirmation</button>
      <button className="secondary" type="button" onClick={() => setEditing(false)}>Cancel</button>
    </form>}
  </div>
}

export function QuickHelpSessionPanel({ request, connection, userId, guest }: {
  request: QuickHelpRequestView & { session: QuickHelpSession; claim: NonNullable<QuickHelpRequestView['claim']> }
  connection: QuickHelpConnection; userId: string; guest: boolean
}) {
  const [editing,setEditing] = useState(false)
  const { session, claim } = request
  const { status, meetup, sharedWindow } = session
  const target = { helpRequestId: request.id, claimId: claim.id }
  const requester = userId === request.requesterId
  const canSchedule = status === 'awaiting_meetup' || status === 'scheduled'
  const canConfirm = status === 'awaiting_meetup' && meetup && Date.parse(meetup.startsAt) > Date.now()
    && !meetup.confirmedUserIds.includes(userId)
  const firstMinute = sharedWindow && Math.ceil(Math.max(Date.now() + 5 * 60_000,Date.parse(sharedWindow.availableFrom)) / 60_000) * 60_000
  const suggestedTime = guest && sharedWindow && firstMinute && firstMinute + request.durationMins * 60_000 <= Date.parse(sharedWindow.availableUntil)
    ? toDhakaInput(firstMinute) : undefined
  return <>
    <div className="coordination-panel">
      <h3>Help session</h3>
      {meetup && <MeetupTime meetup={meetup} memberCount={2} />}
      {canSchedule && <p>{sharedWindow
        ? 'Shared availability · ' + formatDhaka(sharedWindow.availableFrom) + ' – ' + formatDhaka(sharedWindow.availableUntil) + ' Dhaka time'
        : 'No shared availability remains in this request window.'}</p>}
      {canConfirm && <button className="secondary" disabled={!connection.writable}
        onClick={() => void connection.dispatch({ ...target, type: 'confirmMeetup', meetupId: meetup.id })}>Confirm meetup</button>}
      {canSchedule && <button className="secondary" disabled={!sharedWindow && !editing} onClick={() => setEditing(!editing)}>
        {editing ? 'Hide meetup form' : meetup ? 'Propose a new time' : 'Propose a meetup'}
      </button>}
      {editing && canSchedule && <MeetupForm mode={request.meetingMode} writable={connection.writable}
        initialTime={suggestedTime} initialLink={guest ? 'https://example.com/loopswap-demo' : undefined}
        save={async draft => {
          if (await connection.dispatch({ ...target, type: 'proposeMeetup', meetup: draft })) setEditing(false)
        }} />}
      {status === 'scheduled' && <button className="action" disabled={!connection.writable}
        onClick={() => void connection.dispatch({ ...target, type: 'startSession' })}>Start session</button>}
      {status === 'in_progress' && !requester && <button className="action" disabled={!connection.writable}
        onClick={() => void connection.dispatch({ ...target, type: 'markHelpProvided' })}>Mark help provided</button>}
      {status === 'help_provided' && requester && <>
        <button className="action" disabled={!connection.writable}
          onClick={() => void connection.dispatch({ ...target, type: 'confirmResolved' })}>Confirm resolved</button>
        <button className="secondary" disabled={!connection.writable}
          onClick={() => void connection.dispatch({ ...target, type: 'requestMoreHelp' })}>Still need help</button>
      </>}
    </div>
    <FeePanel request={request} connection={connection} userId={userId} />
    <ChatPanel title="Quick Help chat" messages={session.messages} writable={connection.writable} viewerId={userId} tone="coral"
      name={id => id === request.requesterId ? request.requesterName : claim.helperName}
      send={status === 'resolved' ? undefined : text => connection.dispatch({ ...target, type: 'sendMessage', text })} />
    {!requester && status !== 'resolved' && <RelayForm writable={connection.writable}
      relay={note => connection.dispatch({ ...target, type: 'relayHelp', note })} />}
    <SessionHistory session={session} />
  </>
}

import { useState } from 'react'
import { formatDhaka } from '../lib/dhakaTime'
import type { QuickHelpEvent, QuickHelpRequestView, QuickHelpSession } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { ChatPanel, MeetupForm, MeetupTime } from './CoordinationFields'

export const quickHelpSessionLabels: Record<QuickHelpSession['status'], string> = {
  awaiting_meetup: 'Arrange a meetup',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  help_provided: 'Waiting for requester confirmation',
  resolved: 'Resolved',
}

const eventLabel: Record<QuickHelpEvent, string> = {
  created: 'Request posted', claimed: 'Helper claimed the request', accepted: 'Requester accepted the helper',
  declined: 'Requester declined the claim', meetup_proposed: 'Meetup proposed', scheduled: 'Meetup confirmed',
  started: 'Session started', help_provided: 'Helper marked assistance provided', needs_more_help: 'Requester asked for more help',
  resolved: 'Requester confirmed resolution',
}

export function QuickHelpSessionPanel({ request, connection, userId }: {
  request: QuickHelpRequestView & { session: QuickHelpSession; claim: NonNullable<QuickHelpRequestView['claim']> }
  connection: QuickHelpConnection; userId: string
}) {
  const [editing,setEditing] = useState(false)
  const { session, claim } = request
  const { status, meetup, sharedWindow } = session
  const target = { helpRequestId: request.id, claimId: claim.id }
  const requester = userId === request.requesterId
  const canSchedule = status === 'awaiting_meetup' || status === 'scheduled'
  const canConfirm = status === 'awaiting_meetup' && meetup && Date.parse(meetup.startsAt) > Date.now()
    && !meetup.confirmedUserIds.includes(userId)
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
    <ChatPanel title="Quick Help chat" messages={session.messages} writable={connection.writable}
      name={id => id === request.requesterId ? request.requesterName : claim.helperName}
      send={status === 'resolved' ? undefined : text => connection.dispatch({ ...target, type: 'sendMessage', text })} />
    <details className="coordination-panel"><summary>Session history</summary>
      <ol className="chat-list">{session.history.map(event => <li key={event.id}>
        {eventLabel[event.type]} <time dateTime={event.at}>{formatDhaka(event.at)}</time>
      </li>)}</ol>
    </details>
  </>
}

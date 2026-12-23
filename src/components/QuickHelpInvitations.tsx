import { useState } from 'react'
import { displayIdentity, identityLine } from '../lib/authorIdentity'
import { formatDhaka } from '../lib/dhakaTime'
import type { InvitationStatus, InvitationWindow, QuickHelpRequestView, QuickHelpSummary } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { ClaimControl, HelperRecommendations } from './QuickHelpMatching'

const invitationLabel: Record<InvitationStatus, string> = {
  queued: 'In queue', pending: 'Answering now', accepted: 'Accepted', declined: 'Declined',
  expired: 'No answer in time', cancelled: 'Closed',
}
const maxInvites = 5

export const awaitsInvitedHelper = (request: QuickHelpRequestView) =>
  request.invitations.some(item => item.status === 'pending' || item.status === 'queued')
export const invitedToHelp = (request: QuickHelpSummary) => request.invitation?.status === 'pending'

export function InviteHelpers({ request, connection }: { request: QuickHelpRequestView; connection: QuickHelpConnection }) {
  const [picked,setPicked] = useState<string[]>([])
  const [minutes,setMinutes] = useState<InvitationWindow>(30)
  const { invitations, recommendations } = request
  const open = request.status === 'open'
  const awaiting = awaitsInvitedHelper(request)
  const exhausted = !!invitations.length && !awaiting
  // Tick order is the priority order: the first ticked helper is asked first.
  const chosen = picked.flatMap(id => recommendations.filter(helper => helper.id === id))
  const toggle = (helperId: string) => setPicked(current => current.includes(helperId)
    ? current.filter(item => item !== helperId) : current.length < maxInvites ? [...current,helperId] : current)
  return <>
    {!!invitations.length && <>
      <h3>Invited helpers</h3>
      <ul className="help-list">{invitations.map(item => <li key={item.id}>
        <b>{item.helperName}</b><span className="meta"> · {invitationLabel[item.status]}
          {item.status === 'pending' && ` · answer due ${formatDhaka(item.respondBy)}`}</span>
        <p className="meta">{identityLine(displayIdentity(item.helperName,item.helperProgram,item.helperFaculty,item.helperUniversity))}</p>
      </li>)}</ul>
      {open && <p className="meta">{awaiting
        ? 'Invitations go one at a time. Only the helper whose turn it is can see and accept this request; if they pass or run out of time, the next is asked automatically.'
        : 'Every invited helper passed or ran out of time. Choose more helpers below, or cancel the request.'}</p>}
    </>}
    {open && !awaiting && <>
      <h3>{invitations.length ? 'Other suggested helpers' : 'Suggested helpers'}</h3>
      {!!recommendations.length && <div className="copilot-rank-strip">
        <span className="copilot-rank-icon" aria-hidden="true">✦</span>
        <p><strong>Ranked by Jarvis.</strong> Helpers are ranked by topic match, course and availability fit.
          You choose who to invite — nothing is sent automatically.</p>
      </div>}
      <HelperRecommendations recommendations={recommendations} selection={{ picked, toggle }} />
    </>}
    {open && !awaiting && !!recommendations.length && <>
      {!invitations.length && <p className="meta">Tick up to {maxInvites} helpers in the order you want them asked — the numbers show who is first. Only one helper is asked at a time.</p>}
      {exhausted && !!recommendations.length && <p className="meta">Tick helpers in the order you want them asked — the numbers show who is first.</p>}
      <label>Time each helper has to answer<select value={minutes} onChange={e => setMinutes(Number(e.target.value) as InvitationWindow)}>
        <option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={60}>1 hour</option>
      </select></label>
      <button className="action" disabled={!connection.writable || !chosen.length} onClick={async () => {
        if (await connection.dispatch({ type: 'inviteHelpers', helpRequestId: request.id,
          helperIds: chosen.map(helper => helper.id), responseMins: minutes })) setPicked([])
      }}>{chosen.length ? `Invite ${chosen.length} helper${chosen.length === 1 ? '' : 's'} in this order` : 'Select helpers to send this request'}</button>
    </>}
  </>
}

export function InvitationResponse({ request, connection, accepted }: {
  request: QuickHelpSummary; connection: QuickHelpConnection; accepted?: () => void
}) {
  const [declining,setDeclining] = useState(false)
  return <div className="coordination-panel">
    <h3>{request.requesterName} invited you to help</h3>
    <p className="meta">Answer by {formatDhaka(request.invitation!.respondBy)} Dhaka time — after that the next helper is asked.
      Accepting sends your offer to the requester to confirm.</p>
    {request.canClaim ? <ClaimControl invited request={request} connection={connection} claim={() => accepted?.()} />
      : <p className="meta">Your current helper availability no longer fits this request. Update it under Offer help, or decline.</p>}
    {declining ? <div className="chips">
      <button disabled={!connection.writable}
        onClick={() => void connection.dispatch({ type: 'declineInvitation', helpRequestId: request.id })}>Confirm decline</button>
      <button onClick={() => setDeclining(false)}>Keep invitation</button>
    </div> : <button className="secondary" disabled={!connection.writable} onClick={() => setDeclining(true)}>Decline invitation</button>}
  </div>
}

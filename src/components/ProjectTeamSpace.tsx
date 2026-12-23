import { useState } from 'react'
import { Crown, Lock, UserMinus, UserRoundX } from 'lucide-react'
import type { ProjectView } from '../lib/projectContract'
import type { ProjectsConnection } from '../lib/useProjects'
import { AuthorLine } from './AuthorLine'
import { ChatPanel } from './CoordinationFields'

// The private team space: member list with owner controls plus the members-only group chat.
// Membership is derived server-side — this panel only renders for members.
export function ProjectTeamSpace({ view, connection, viewerId }: {
  view: ProjectView; connection: ProjectsConnection; viewerId: string
}) {
  const [confirming,setConfirming] = useState<string | null>(null)
  const [busy,setBusy] = useState(false)
  const own = view.ownerId === viewerId

  async function remove(memberId: string) {
    if (!connection.writable || busy) return
    setBusy(true)
    await connection.dispatch({ type: 'removeMember', projectId: view.id, memberId })
    setBusy(false)
    setConfirming(null)
  }

  return <section aria-label="Team space">
    <h2>Team ({view.members.length} of {view.maxTeamSize})</h2>
    <p className="team-privacy"><Lock size={13} aria-hidden="true" /> Only accepted team members can read this chat</p>
    <div className="surface">
      <ul className="member-list">
        {view.members.map(member => <li key={member.id} className="member-row">
          <AuthorLine name={member.name} program={member.program} faculty={member.faculty} university={member.university} />
          {member.owner
            ? <span className="meta owner-badge"><Crown size={13} aria-hidden="true" /> Owner</span>
            : own && <span className="member-actions">
              {confirming === member.id
                ? <>
                  <button type="button" className="secondary" disabled={busy} onClick={() => void remove(member.id)}>
                    <UserRoundX size={13} aria-hidden="true" /> Confirm remove</button>
                  <button type="button" className="secondary" onClick={() => setConfirming(null)}>Keep</button>
                </>
                : <button type="button" className="secondary" disabled={!connection.writable}
                    onClick={() => setConfirming(member.id)} aria-label={`Remove ${member.name} from the team`}>
                  <UserMinus size={13} aria-hidden="true" /> Remove</button>}
              </span>}
        </li>)}
      </ul>
      {!!view.openSeats && view.status === 'open' &&
        <p className="meta">{view.openSeats} seat{view.openSeats === 1 ? '' : 's'} still open.</p>}
    </div>
    <ChatPanel title="Team chat" messages={view.messages} writable={connection.writable} viewerId={viewerId} tone="teal"
      name={userId => view.members.find(member => member.id === userId)?.name
        ?? view.messages.find(message => message.userId === userId)?.authorName ?? 'Former member'}
      send={view.status === 'closed' || view.status === 'completed' ? undefined
        : text => connection.dispatch({ type: 'sendMessage', projectId: view.id, text })} />
  </section>
}

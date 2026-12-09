import { useState } from 'react'
import type { Intent, Ring } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'
import { ChatPanel, MeetupForm, MeetupTime } from './CoordinationFields'

function MeetupPanel({ ring, demo, userId }: { ring: Ring; demo: Demo; userId: string }) {
  const [editing,setEditing] = useState(false)
  const meetup = ring.meetup
  const locked = ring.status === 'locked'
  const confirmed = meetup?.confirmedUserIds.includes(userId)
  const current = !!meetup && Date.parse(meetup.startsAt) > Date.now()
  return <div className="coordination-panel">
    <h3>Ring meetup</h3>
    {meetup ? <>
      <MeetupTime meetup={meetup} memberCount={ring.members.length} />
      {locked && current && !confirmed && <button className="secondary" disabled={!demo.writable}
        onClick={() => void demo.dispatch({ type: 'confirmMeetup', ringId: ring.id, userId, meetupId: meetup.id })}>Confirm meetup</button>}
    </> : <p>No meetup proposed yet.</p>}
    {locked && <button className="secondary" onClick={() => setEditing(!editing)}>
      {editing ? 'Hide meetup form' : meetup ? 'Propose a new time' : 'Propose a meetup'}</button>}
    {locked && editing && <MeetupForm writable={demo.writable} save={async meetup => {
      if (await demo.dispatch({ type: 'proposeMeetup', ringId: ring.id, userId, meetup })) setEditing(false)
    }} />}
  </div>
}

export function RingCoordination({ ring, demo, userId, members }: { ring: Ring; demo: Demo; userId: string; members: Intent[] }) {
  return <>
    <MeetupPanel ring={ring} demo={demo} userId={userId} />
    <ChatPanel title="Ring chat" messages={ring.messages ?? []} writable={demo.writable} viewerId={userId} tone="indigo"
      name={id => members.find(member => member.userId === id)?.userName ?? 'Ring member'}
      send={ring.status === 'locked' ? text => demo.dispatch({ type: 'sendMessage', ringId: ring.id, userId, text }) : undefined} />
  </>
}

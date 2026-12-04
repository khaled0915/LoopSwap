import { useState } from 'react'
import { spots, type Intent, type Ring } from '../lib/skillExchange'
import type { Demo } from '../lib/useDemoExchange'

const dhaka = new Intl.DateTimeFormat('en-BD', {
  timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short',
})

function MeetupPanel({ ring, demo, userId }: { ring: Ring; demo: Demo; userId: string }) {
  const [startsAt,setStartsAt] = useState('')
  const [place,setPlace] = useState(spots[0])
  const [link,setLink] = useState('')
  const [editing,setEditing] = useState(false)
  const meetup = ring.meetup
  const locked = ring.status === 'locked'
  const confirmed = meetup?.confirmedUserIds.includes(userId)
  const current = !!meetup && Date.parse(meetup.startsAt) > Date.now()
  return <div className="coordination-panel">
    <h3>Ring meetup</h3>
    {meetup ? <>
      <p>{dhaka.format(new Date(meetup.startsAt))} Dhaka time · {meetup.place}</p>
      <p>{meetup.confirmedUserIds.length === ring.members.length ? 'Confirmed' :
        `${meetup.confirmedUserIds.length}/${ring.members.length} confirmed`}</p>
      {meetup.link && <a className="secondary meetup-link" href={meetup.link} target="_blank" rel="noreferrer">Open meeting link</a>}
      {locked && current && !confirmed && <button className="secondary" disabled={!demo.writable}
        onClick={() => void demo.dispatch({ type: 'confirmMeetup', ringId: ring.id, userId, meetupId: meetup.id })}>Confirm meetup</button>}
    </> : <p>No meetup proposed yet.</p>}
    {locked && <button className="secondary" onClick={() => setEditing(!editing)}>
      {editing ? 'Hide meetup form' : meetup ? 'Propose a new time' : 'Propose a meetup'}</button>}
    {locked && editing && <form onSubmit={async e => {
      e.preventDefault()
      if (await demo.dispatch({ type: 'proposeMeetup', ringId: ring.id, userId,
        meetup: { startsAt: startsAt + '+06:00', place, link: place === 'Online' ? link : undefined } })) {
        setStartsAt('')
        setLink('')
        setEditing(false)
      }
    }}>
      <label>Meetup time in Dhaka<input type="datetime-local" required value={startsAt}
        onChange={e => setStartsAt(e.target.value)} /></label>
      <label>Meetup place<select value={place} onChange={e => setPlace(e.target.value)}>
        {spots.map(spot => <option key={spot}>{spot}</option>)}</select></label>
      {place === 'Online' && <label>Meeting link<input type="url" required maxLength={500} value={link}
        onChange={e => setLink(e.target.value)} /></label>}
      <button className="action" disabled={!demo.writable}>Save meetup proposal</button>
    </form>}
  </div>
}

export function RingCoordination({ ring, demo, userId, members }: { ring: Ring; demo: Demo; userId: string; members: Intent[] }) {
  const [text,setText] = useState('')
  const messages = ring.messages ?? []
  return <>
    <MeetupPanel ring={ring} demo={demo} userId={userId} />
    <div className="coordination-panel">
      <h3>Ring chat</h3>
      {messages.length ? <ol className="chat-list" aria-label="Messages">{messages.map(message => <li key={message.id}>
        <b>{members.find(member => member.userId === message.userId)?.userName ?? 'Ring member'}</b>
        <time dateTime={message.sentAt}>{dhaka.format(new Date(message.sentAt))}</time>
        <p>{message.text}</p>
      </li>)}</ol> : <p>No messages yet.</p>}
      {ring.status === 'locked' && <form onSubmit={async e => {
        e.preventDefault()
        const sent = text
        if (await demo.dispatch({ type: 'sendMessage', ringId: ring.id, userId, text: sent })) {
          setText(current => current === sent ? '' : current)
        }
      }}>
        <label>Message<textarea rows={2} required maxLength={1000} value={text} onChange={e => setText(e.target.value)} /></label>
        <button className="action" disabled={!demo.writable || !text.trim()}>Send message</button>
      </form>}
    </div>
  </>
}

import { useState } from 'react'
import { formatDhaka, fromDhakaInput } from '../lib/dhakaTime'
import { spots, type ChatMessage, type Meetup, type MeetupDraft } from '../lib/skillExchange'

export function MeetupTime({ meetup, memberCount }: { meetup: Meetup; memberCount: number }) {
  return <>
    <p>{formatDhaka(meetup.startsAt)} Dhaka time · {meetup.place}</p>
    <p>{meetup.confirmedUserIds.length === memberCount ? 'Confirmed' : `${meetup.confirmedUserIds.length}/${memberCount} confirmed`}</p>
    {meetup.link && <a className="secondary meetup-link" href={meetup.link} target="_blank" rel="noreferrer">Open meeting link</a>}
  </>
}

export function MeetupForm({ save, writable, mode, initialTime = '', initialLink = '' }: {
  save: (meetup: MeetupDraft) => Promise<void>; writable: boolean; mode?: 'online' | 'campus'; initialTime?: string; initialLink?: string
}) {
  const [startsAt,setStartsAt] = useState(initialTime)
  const [place,setPlace] = useState(mode === 'online' ? 'Online' : spots[0])
  const [link,setLink] = useState(initialLink)
  return <form onSubmit={e => {
    e.preventDefault()
    void save({ startsAt: fromDhakaInput(startsAt), place, link: place === 'Online' ? link : undefined })
  }}>
    <label>Meetup time in Dhaka<input type="datetime-local" required value={startsAt}
      onChange={e => setStartsAt(e.target.value)} /></label>
    {mode !== 'online' && <label>Meetup place<select value={place} onChange={e => setPlace(e.target.value)}>
      {spots.filter(spot => mode !== 'campus' || spot !== 'Online').map(spot => <option key={spot}>{spot}</option>)}
    </select></label>}
    {place === 'Online' && <label>Meeting link<input type="url" required maxLength={500} value={link}
      onChange={e => setLink(e.target.value)} /></label>}
    <button className="action" disabled={!writable}>Save meetup proposal</button>
  </form>
}

export function ChatPanel({ title, messages, name, writable, send }: {
  title: string; messages: ChatMessage[]; name: (userId: string) => string
  writable: boolean; send?: (text: string) => Promise<boolean>
}) {
  const [text,setText] = useState('')
  return <div className="coordination-panel">
    <h3>{title}</h3>
    {messages.length ? <ol className="chat-list" aria-label="Messages">{messages.map(message => <li key={message.id}>
      <b>{name(message.userId)}</b>
      <time dateTime={message.sentAt}>{formatDhaka(message.sentAt)}</time>
      <p>{message.text}</p>
    </li>)}</ol> : <p>No messages yet.</p>}
    {send && <form onSubmit={async e => {
      e.preventDefault()
      const sent = text
      if (await send(sent)) setText(current => current === sent ? '' : current)
    }}>
      <label>Message<textarea rows={2} required maxLength={1000} value={text} onChange={e => setText(e.target.value)} /></label>
      <button className="action" disabled={!writable || !text.trim()}>Send message</button>
    </form>}
  </div>
}

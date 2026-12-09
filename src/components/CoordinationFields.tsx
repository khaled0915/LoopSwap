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

export function ChatPanel({ title, messages, name, writable, send, viewerId, tone = 'indigo' }: {
  title: string; messages: ChatMessage[]; name: (userId: string) => string
  writable: boolean; send?: (text: string) => Promise<boolean>; viewerId?: string; tone?: 'indigo' | 'coral' | 'teal'
}) {
  const [text,setText] = useState('')
  return <div className={`coordination-panel chat-tone-${tone}`}>
    <h3>{title}</h3>
    {messages.length ? <ol className="chat-list bubble-chat" aria-label="Messages">{messages.map(message => {
      const own = viewerId !== undefined && message.userId === viewerId
      return <li key={message.id} className={own ? 'bubble-row own' : 'bubble-row'}>
        <div className={own ? 'bubble own' : 'bubble'}>
          {!own && <b className="bubble-name">{name(message.userId)}</b>}
          <p>{message.text}</p>
          <time dateTime={message.sentAt}>{formatDhaka(message.sentAt)}</time>
        </div>
      </li>
    })}</ol> : <p>No messages yet.</p>}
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

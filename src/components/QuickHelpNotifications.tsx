import { useEffect } from 'react'
import { BellRing, CircleCheck, CircleX, HandHeart, PartyPopper } from 'lucide-react'
import type { QuickHelpNotification } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'

const icons = { invitation: BellRing, accepted: CircleCheck, declined: CircleX, offer: HandHeart, offer_accepted: PartyPopper } as const

function when(isoDate: string) {
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(isoDate)) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(isoDate).toLocaleDateString()
}

// The persistent feed behind the bell: every invitation sent your way and every answer
// to your invitations, newest first. Opening Needs attention marks everything read.
export function QuickHelpNotifications({ connection }: { connection: QuickHelpConnection }) {
  const notifications = connection.snapshot?.notifications ?? []
  const unread = notifications.filter(note => !note.read)
  useEffect(() => {
    if (unread.length && connection.writable) void connection.dispatch({ type: 'readNotifications' })
    // Only the unread count decides whether another mark-read pass is needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread.length, connection.writable])
  if (!notifications.length) return null
  return <section className="surface" aria-label="Notifications">
    <h2>Notifications</h2>
    <ul className="notification-feed">
      {notifications.map(note => {
        const Icon = icons[note.kind]
        return <li key={note.id} className={note.read ? 'notification-row' : 'notification-row unread'}>
          <Icon size={18} aria-hidden="true" />
          <div>
            <strong>{note.title}</strong>
            <span className="notification-detail">{note.body} · {when(note.createdAt)}</span>
          </div>
          {!note.read && <span className="bell-dot inline-dot" aria-label="Unread" />}
        </li>
      })}
    </ul>
  </section>
}

export function unreadNotifications(connection: QuickHelpConnection) {
  return (connection.snapshot?.notifications ?? []).filter((note: QuickHelpNotification) => !note.read).length
}

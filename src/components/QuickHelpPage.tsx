import { useState } from 'react'
import { activityLink } from '../lib/navigation'
import type { QuickHelpConnection } from '../lib/useQuickHelp'

export function QuickHelpDemoTools({ connection, reset }: { connection: QuickHelpConnection; reset: () => Promise<boolean> }) {
  const [restored,setRestored] = useState(false)
  return <aside className="notice" aria-label="Quick Help demo">
    <strong>Quick Help demo</strong><p>Fictional requests and chats are saved in this browser.</p>
    <div className="chips">
      <button disabled={connection.busy} onClick={async () => {
        setRestored(false)
        if (await reset()) setRestored(true)
      }}>Reset Quick Help Demo</button>
      <a className="secondary" href={activityLink('quick-help','requests')}>View my demo requests</a>
    </div>
    {restored && <p role="status">Demo restored. Khaled’s JavaScript request is open.</p>}
  </aside>
}

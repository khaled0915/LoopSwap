import { useRef, useState } from 'react'
import type { DemoPersona } from '../lib/demoQuickHelp'
import { useGuestQuickHelp } from '../lib/useGuestQuickHelp'
import { useQuickHelp, type QuickHelpConnection } from '../lib/useQuickHelp'
import { LoadingScreen } from './DemoFeedback'
import { QuickHelpExplore, QuickHelpFeedback } from './QuickHelpExplore'
import { QuickHelpPost } from './QuickHelpForms'

type Tab = 'post' | 'explore' | null

function QuickHelpView({ connection, userId, tab, reset }: {
  connection: QuickHelpConnection; userId: string; tab: Tab; reset?: () => Promise<boolean>
}) {
  const postPanel = useRef<HTMLDivElement>(null)
  const [resetDone,setResetDone] = useState(false)
  return <>
    {tab && reset && <aside className="notice" aria-label="Quick Help demo">
      <strong>Quick Help demo</strong><p>Fictional requests and chats are saved in this browser.</p>
      {tab === 'explore' && <button className="secondary" disabled={connection.busy} onClick={async () => {
        setResetDone(false)
        if (await reset()) setResetDone(true)
      }}>Reset Quick Help Demo</button>}
      {tab === 'explore' && resetDone && <p role="status">Demo restored. Khaled’s JavaScript request is open.</p>}
    </aside>}
    {tab && <QuickHelpFeedback connection={connection} />}
    {tab && !connection.ready && !connection.readError && <LoadingScreen label="Quick Help" />}
    {(connection.ready || connection.readError) && <div ref={postPanel} hidden={tab !== 'post'}>
      <QuickHelpPost key={userId} connection={connection} posted={() => {
        if (postPanel.current && !postPanel.current.hidden) location.hash = 'explore'
      }} />
    </div>}
    {tab === 'explore' && connection.ready && <QuickHelpExplore connection={connection} userId={userId} guest={!!reset} />}
  </>
}

type AccountProps = { token: string; userId: string; tab: Tab }
function AccountQuickHelp({ token, userId, tab }: AccountProps) {
  const connection = useQuickHelp(token,tab !== null)
  return <QuickHelpView connection={connection} userId={userId} tab={tab} />
}

type GuestProps = { guestPersona: DemoPersona; tab: Tab }
function GuestQuickHelp({ guestPersona, tab }: GuestProps) {
  const connection = useGuestQuickHelp(guestPersona)
  return <QuickHelpView connection={connection} userId={guestPersona} tab={tab} reset={connection.reset} />
}

export default function QuickHelpPage(props: AccountProps | GuestProps) {
  return 'guestPersona' in props ? <GuestQuickHelp {...props} /> : <AccountQuickHelp {...props} />
}

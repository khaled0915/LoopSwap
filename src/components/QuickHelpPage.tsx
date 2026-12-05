import { useRef } from 'react'
import { useQuickHelp } from '../lib/useQuickHelp'
import { LoadingScreen } from './DemoFeedback'
import { QuickHelpExplore, QuickHelpFeedback } from './QuickHelpExplore'
import { QuickHelpPost } from './QuickHelpForms'

export default function QuickHelpPage({ token, userId, tab }: { token: string; userId: string; tab: 'post' | 'explore' | null }) {
  const connection = useQuickHelp(token,tab !== null)
  const postPanel = useRef<HTMLDivElement>(null)
  return <>
    {tab && <QuickHelpFeedback connection={connection} />}
    {tab && !connection.ready && !connection.readError && <LoadingScreen label="Quick Help" />}
    {(connection.ready || connection.readError) && <div ref={postPanel} hidden={tab !== 'post'}>
      <QuickHelpPost connection={connection} posted={() => {
        if (postPanel.current && !postPanel.current.hidden) location.hash = 'explore'
      }} />
    </div>}
    {tab === 'explore' && connection.ready && <QuickHelpExplore connection={connection} userId={userId} />}
  </>
}

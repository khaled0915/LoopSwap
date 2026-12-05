import { useQuickHelp } from '../lib/useQuickHelp'
import { LoadingScreen } from './DemoFeedback'
import { QuickHelpExplore, QuickHelpFeedback } from './QuickHelpExplore'
import { QuickHelpPost } from './QuickHelpForms'

export default function QuickHelpPage({ token, userId, tab }: { token: string; userId: string; tab: 'post' | 'explore' }) {
  const connection = useQuickHelp(token)
  return <>
    <QuickHelpFeedback connection={connection} />
    {!connection.ready && !connection.readError && <LoadingScreen label="Quick Help" />}
    {tab === 'post' && (connection.ready || connection.readError) &&
      <QuickHelpPost connection={connection} posted={() => { location.hash = 'explore' }} />}
    {tab === 'explore' && connection.ready && <QuickHelpExplore connection={connection} userId={userId} />}
  </>
}

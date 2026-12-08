import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { Account, Recovery } from './components/Account'
import { AppFrame } from './components/AppFrame'
import { DemoFeedback, LoadingScreen } from './components/DemoFeedback'
import { PracticeSignup } from './components/PracticeSignup'
import { Workspace } from './components/Workspace'
import { homeLink } from './lib/navigation'
import { emptyProfileDetails, initials } from './lib/profileDetails'
import { personas, skillLabel } from './lib/skillExchange'
import { isStudentEmail } from './lib/studentEmail'
import { accountClient } from './lib/supabase'
import { useAccount } from './lib/useAccount'
import { useCampusExchange } from './lib/useCampusExchange'
import { useDemoExchange } from './lib/useDemoExchange'
import { useDemoAssistant } from './lib/demoAssistant'
import { useAssistant } from './lib/useAssistant'
import { useGuestProjects } from './lib/useGuestProjects'
import { useGuestQuickHelp } from './lib/useGuestQuickHelp'
import { useProjects } from './lib/useProjects'
import { useQuickHelp } from './lib/useQuickHelp'

function sessionValue(key: string) {
  try { return sessionStorage.getItem(key) } catch { return null }
}

function setSessionValue(key: string, value: string) {
  try { sessionStorage.setItem(key,value) } catch { /* The current tab still works without storage. */ }
}

function Guest({ leave }: { leave: () => void }) {
  const demo = useDemoExchange()
  const [persona,setPersona] = useState(() => personas.find(name => name === sessionValue('loopswap.persona')) ?? personas[0])
  const help = useGuestQuickHelp(persona)
  const projects = useGuestProjects(persona)
  const assistant = useDemoAssistant(persona)
  const profile = demo.exchange.profiles.find(p => p.name === persona)
  if (!profile) return <AppFrame connection={demo}><main><DemoFeedback demo={demo} />
    {!demo.readError && <LoadingScreen label="demo" />}<button className="secondary" onClick={leave}>Exit demo</button>
  </main></AppFrame>
  const ownSwaps = demo.exchange.intents.filter(intent => intent.userId === profile.id)
  const availability = help.snapshot?.availability ?? []
  const unique = (values: string[]) => [...new Set(values)]
  const details = { ...emptyProfileDetails, teachSkills: unique(ownSwaps.map(intent => skillLabel(intent.offerSkill))),
    learnSkills: unique(ownSwaps.map(intent => skillLabel(intent.needSkill))),
    courses: unique([...ownSwaps,...availability].flatMap(item => item.courseCode ? [item.courseCode.toUpperCase()] : [])),
    helpTopics: unique(availability.map(item => skillLabel(item.topic))) }
  const identity = <><label className="persona">
    <select aria-label="Demo identity" value={persona} onChange={e => {
      const next = personas.find(name => name === e.target.value)
      if (next) { setPersona(next); setSessionValue('loopswap.persona',next) }
    }}>{personas.map(name => <option key={name}>{name}</option>)}</select>
    <ChevronDown size={13} aria-hidden="true" />
  </label><a className="avatar" href="#profile" aria-label="Open profile">{initials(profile.name)}</a></>
  return <Workspace key={persona} demo={demo} profile={{ ...profile, details }} help={help} projects={projects} assistant={assistant} helpActor={persona} resetHelp={help.reset} identity={identity}
    modeActions={<button className="secondary" onClick={leave}>Exit demo</button>} />
}

function Campus({ session, enterDemo }: { session: Session; enterDemo: () => void }) {
  const campus = useCampusExchange(session.access_token)
  const help = useQuickHelp(session.access_token,!!campus.profile)
  const projects = useProjects(session.access_token,!!campus.profile)
  const assistant = useAssistant(session.access_token,!!campus.profile)
  const [name,setName] = useState(() => typeof session.user.user_metadata.display_name === 'string'
    ? session.user.user_metadata.display_name.slice(0,40) : '')
  const [signingOut,setSigningOut] = useState(false)
  const [signOutError,setSignOutError] = useState('')
  const signOut = <><button className="secondary" disabled={signingOut} onClick={async () => {
    setSigningOut(true)
    try {
      const result = await accountClient?.auth.signOut({ scope: 'local' })
      setSignOutError(result?.error?.message ?? '')
    } catch { setSignOutError('Could not sign out. Try again.') }
    finally { setSigningOut(false) }
  }}>Sign out</button>{signOutError && <p role="alert">{signOutError}</p>}</>
  const tryDemo = <button className="secondary" onClick={enterDemo}>Try Demo</button>
  if (campus.profile) return <Workspace key={campus.profile.id} demo={campus} profile={campus.profile} help={help} projects={projects} assistant={assistant}
    communityToken={session.access_token}
    helpActor={campus.profile.id} studentVerified={!!session.user.email_confirmed_at && isStudentEmail(session.user.email)}
    saveProfile={change => campus.dispatch(change)}
    identity={<a className="avatar" href="#profile" aria-label="Open profile">{initials(campus.profile.name)}</a>}
    modeActions={tryDemo} profileActions={signOut} />
  return <AppFrame connection={campus}><main>
    <div className="mode-bar"><span>Campus Skill Exchange</span><div className="mode-actions">{tryDemo}{signOut}</div></div>
    <DemoFeedback demo={campus} />
    {!campus.ready && !campus.readError && <LoadingScreen label="account" />}
    {campus.ready && <form onSubmit={e => { e.preventDefault(); void campus.dispatch({ type: 'profile', name }) }}>
      <h1>Set up your profile</h1>
      <label>Display name<input required minLength={2} maxLength={40} autoComplete="nickname"
        value={name} onChange={e => setName(e.target.value)} /></label>
      <button className="action" disabled={name.trim().length < 2 || !campus.writable}>Join the skill exchange</button>
    </form>}
  </main></AppFrame>
}

export default function App() {
  const account = useAccount()
  const [guest,setGuest] = useState(() => sessionValue('loopswap.mode') === 'guest')
  const [practice,setPractice] = useState(false)
  const mode = (demo: boolean) => {
    setPractice(false)
    setGuest(demo)
    setSessionValue('loopswap.mode',demo ? 'guest' : 'account')
    location.hash = homeLink
  }
  if (account.recovery) return <AppFrame><main>{account.loading ? <LoadingScreen label="password recovery" /> :
    <Recovery active={account.recoveryReady} done={account.leaveRecovery} />}</main></AppFrame>
  if (guest) return <Guest leave={() => mode(false)} />
  if (account.session) return <Campus key={account.session.user.id} session={account.session} enterDemo={() => mode(true)} />
  if (practice) return <AppFrame><main><PracticeSignup enterDemo={() => mode(true)} back={() => setPractice(false)} /></main></AppFrame>
  return <AppFrame><main>{account.loading ? <>
    <LoadingScreen label="account" /><button className="secondary full" onClick={() => mode(true)}>Try Demo</button>
  </> : <Account demo={() => mode(true)} practice={() => setPractice(true)} />}</main></AppFrame>
}

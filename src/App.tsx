import { lazy, Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Braces, ChevronDown, Compass, Orbit, Plus, Repeat2 } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { Account, Recovery } from './components/Account'
import { DemoFeedback, LoadingScreen } from './components/DemoFeedback'
import { Rings } from './components/Rings'
import { Post } from './components/Post'
import { Explore } from './components/Explore'
import { Engine } from './components/Engine'
import { RequestModePicker, type RequestMode } from './components/RequestModePicker'
import type { DemoPersona } from './lib/demoQuickHelp'
import { defaultDraft, personas, uuid, type Draft, type Profile } from './lib/skillExchange'
import { useAccount } from './lib/useAccount'
import { useCampusExchange } from './lib/useCampusExchange'
import { useDemoExchange, type Demo } from './lib/useDemoExchange'
import { accountClient } from './lib/supabase'

const QuickHelpPage = lazy(() => import('./components/QuickHelpPage'))

const tabs = [
  { id: 'rings', label: 'Rings', icon: Orbit },
  { id: 'post', label: 'Post', icon: Plus },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'engine', label: 'Engine & Demo', icon: Braces },
] as const

function currentTab() {
  return tabs.find(tab => '#' + tab.id === location.hash) ?? tabs[0]
}

function subscribeToNavigation(update: () => void) {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}

function sessionValue(key: string) {
  try { return sessionStorage.getItem(key) } catch { return null }
}

function setSessionValue(key: string, value: string) {
  try { sessionStorage.setItem(key,value) } catch { /* The current tab still works without storage. */ }
}

function Frame({ children, identity, connection, navigation }: {
  children: ReactNode; identity?: ReactNode; connection?: Demo; navigation?: ReactNode
}) {
  const dbStatus = connection && (connection.source === 'Local demo' ? 'Local Fallback' : connection.readError ? 'Disconnected'
    : connection.ready ? 'Live DB' : 'Checking DB')
  return <div className="app max-w-[414px] mx-auto min-h-[100dvh] overflow-x-hidden">
    <header><div className="brand">
      <span className="mark"><Repeat2 size={23} /></span>
      <div className="brand-label">LoopSwap
        {dbStatus && <span className="db-badge" data-source={dbStatus} role="status">{dbStatus}</span>}
      </div>
    </div>{identity}</header>
    {children}
    {navigation}
  </div>
}

function Workspace({ demo, profile, identity, actions, token, guestPersona }: {
  demo: Demo; profile: Profile; identity: ReactNode; actions?: ReactNode; token?: string; guestPersona?: DemoPersona
}) {
  const tab = useSyncExternalStore(subscribeToNavigation,currentTab)
  const [draft,setDraft] = useState<Draft>(defaultDraft)
  const [draftId,setDraftId] = useState(uuid)
  const modeKey = guestPersona ? 'loopswap.guest.requestMode' : 'loopswap.requestMode'
  const [requestMode,setRequestMode] = useState<RequestMode>(() =>
    sessionValue(modeKey) === 'quick-help' ? 'quick-help' : 'exchange')
  const [openedQuickHelp,setOpenedQuickHelp] = useState(requestMode === 'quick-help')
  const requestTab = tab.id === 'post' || tab.id === 'explore' ? tab.id : null
  const helpTab = requestMode === 'quick-help' ? requestTab : null
  function chooseMode(mode: RequestMode) {
    setRequestMode(mode)
    setSessionValue(modeKey,mode)
    if (mode === 'quick-help') setOpenedQuickHelp(true)
  }
  useEffect(() => {
    document.title = tab.label + ' · LoopSwap AIUB'
    window.scrollTo(0,0)
  },[tab])

  return <Frame connection={demo} identity={identity} navigation={<nav aria-label="Main navigation">
    {tabs.map(({ id,label,icon: Icon }) => <a key={id} href={'#' + id} aria-current={id === tab.id ? 'page' : undefined}>
      <span><Icon size={21} strokeWidth={1.8} /></span>{label}
    </a>)}
  </nav>}>
    <main aria-label={tab.label}>
      {actions}
      {!helpTab && <DemoFeedback demo={demo} />}
      {!demo.ready && !demo.readError && <LoadingScreen label={tab.label} />}
      {demo.ready && <>
        {requestTab && <RequestModePicker mode={requestMode} choose={chooseMode} />}
        {openedQuickHelp && <Suspense fallback={helpTab && <LoadingScreen label="Quick Help" />}>
          {guestPersona && <QuickHelpPage guestPersona={guestPersona} tab={helpTab} />}
          {token && <QuickHelpPage token={token} userId={profile.id} tab={helpTab} />}
        </Suspense>}
        {tab.id === 'rings' && <Rings demo={demo} userId={profile.id} prepareSwap={() => chooseMode('exchange')} />}
        {!helpTab && tab.id === 'post' && <Post demo={demo} profile={profile} draft={draft} update={setDraft} id={draftId}
          posted={() => { setDraftId(uuid()); setDraft(defaultDraft); location.hash = 'rings' }} />}
        {!helpTab && tab.id === 'explore' && <Explore demo={demo} profile={profile} draft={draft} draftId={draftId}
          prefill={next => { setDraft(next); location.hash = 'post' }} />}
        {tab.id === 'engine' && <Engine demo={demo} userId={profile.id}
          openGuestHelp={guestPersona ? () => chooseMode('quick-help') : undefined} />}
      </>}
    </main>
  </Frame>
}

function Guest({ leave }: { leave: () => void }) {
  const demo = useDemoExchange()
  const [persona,setPersona] = useState(() => personas.find(name => name === sessionValue('loopswap.persona')) ?? personas[0])
  const profile = demo.exchange.profiles.find(p => p.name === persona)!
  return <Workspace demo={demo} profile={profile} guestPersona={persona} identity={<label className="persona">
    <select aria-label="Demo identity" value={persona} onChange={e => {
      const next = personas.find(name => name === e.target.value)
      if (next) { setPersona(next); setSessionValue('loopswap.persona',next) }
    }}>{personas.map(name => <option key={name}>{name}</option>)}</select>
    <ChevronDown size={13} aria-hidden="true" />
  </label>} actions={<div className="mode-bar"><span>Judge demo</span><button className="secondary" onClick={leave}>Exit demo</button></div>} />
}

function Campus({ session, enterDemo }: { session: Session; enterDemo: () => void }) {
  const campus = useCampusExchange(session.access_token)
  const [name,setName] = useState(() => typeof session.user.user_metadata.display_name === 'string'
    ? session.user.user_metadata.display_name.slice(0,40) : '')
  const [signingOut,setSigningOut] = useState(false)
  const [signOutError,setSignOutError] = useState('')
  const actions = <div className="mode-bar">
    <span>{campus.canRunDemo ? 'Showcase sandbox' : 'Campus Skill Exchange'}</span>
    <div className="mode-actions">
      <button className="secondary" onClick={enterDemo}>Try Demo</button>
      <button className="secondary" disabled={signingOut} onClick={async () => {
        setSigningOut(true)
        try {
          const result = await accountClient?.auth.signOut({ scope: 'local' })
          setSignOutError(result?.error?.message ?? '')
        } catch { setSignOutError('Could not sign out. Try again.') }
        finally { setSigningOut(false) }
      }}>Sign out</button>
      {signOutError && <p role="alert">{signOutError}</p>}
    </div>
  </div>
  if (campus.profile) return <Workspace demo={campus} profile={campus.profile} token={session.access_token}
    identity={<span className="current-profile">{campus.profile.name}</span>} actions={actions} />
  return <Frame connection={campus}><main>
    {actions}<DemoFeedback demo={campus} />
    {!campus.ready && !campus.readError && <LoadingScreen label="account" />}
    {campus.ready && <form onSubmit={e => { e.preventDefault(); void campus.dispatch({ type: 'profile', name }) }}>
      <h1>Set up your profile</h1>
      <label>Display name<input required minLength={2} maxLength={40} autoComplete="nickname"
        value={name} onChange={e => setName(e.target.value)} /></label>
      <button className="action" disabled={name.trim().length < 2 || !campus.writable}>Join the skill exchange</button>
    </form>}
  </main></Frame>
}

export default function App() {
  const account = useAccount()
  const [guest,setGuest] = useState(() => sessionValue('loopswap.mode') === 'guest')
  const mode = (demo: boolean) => { setGuest(demo); setSessionValue('loopswap.mode',demo ? 'guest' : 'account') }
  if (account.recovery) return <Frame><main>{account.loading ? <LoadingScreen label="password recovery" /> :
    <Recovery active={account.recoveryReady} done={account.leaveRecovery} />}</main></Frame>
  if (guest) return <Guest leave={() => mode(false)} />
  if (account.session) return <Campus key={account.session.user.id} session={account.session} enterDemo={() => mode(true)} />
  return <Frame><main>{account.loading ? <>
    <LoadingScreen label="account" /><button className="secondary full" onClick={() => mode(true)}>Try Demo</button>
  </> : <Account demo={() => mode(true)} />}</main></Frame>
}

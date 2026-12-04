import { useEffect, useState, useSyncExternalStore } from 'react'
import { Braces, ChevronDown, Compass, Orbit, Plus, Repeat2 } from 'lucide-react'
import { Rings } from './components/Rings'
import { Post } from './components/Post'
import { Explore } from './components/Explore'
import { Engine } from './components/Engine'
import { defaultDraft, personas, uuid, type Draft } from './lib/market'
import { useMarket } from './lib/useMarket'
import { DemoFeedback, LoadingScreen } from './components/DemoFeedback'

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

function initialPersona() {
  try {
    const saved = sessionStorage.getItem('loopswap.persona')
    return personas.find(name => name === saved) ?? personas[0]
  } catch {
    return personas[0]
  }
}

export default function App() {
  const tab = useSyncExternalStore(subscribeToNavigation, currentTab)
  const [persona, setPersona] = useState(initialPersona)
  const demo = useMarket()
  const profile = demo.market.profiles.find(p => p.name === persona)!
  const [draft, setDraft] = useState<Draft>(defaultDraft)
  const [draftId, setDraftId] = useState(uuid)
  const dbStatus = demo.source === 'Local demo' || demo.readError ? 'Local Fallback' : demo.ready ? 'Live DB' : 'Checking DB'
  useEffect(() => {
    document.title = tab.label + ' · LoopSwap AIUB'
    window.scrollTo(0, 0)
  }, [tab])

  function switchPersona(name: typeof personas[number]) {
    setPersona(name)
    try { sessionStorage.setItem('loopswap.persona', name) } catch { /* Session memory still works. */ }
  }

  return (
    <div className="app max-w-[414px] mx-auto min-h-[100dvh] overflow-x-hidden">
      <header>
        <div className="brand">
          <span className="mark"><Repeat2 size={23} /></span>
          <div className="brand-label">
            LoopSwap
            <span className="db-badge" data-source={dbStatus} role="status">{dbStatus}</span>
          </div>
        </div>
        <label className="persona">
          <select aria-label="Demo identity" value={persona} onChange={e => switchPersona(e.target.value as typeof persona)}>
            {personas.map(name => <option key={name}>{name}</option>)}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>
      </header>
      <main aria-label={tab.label}>
        <DemoFeedback demo={demo} />
        {!demo.ready && !demo.readError && <LoadingScreen label={tab.label} />}
        {demo.ready && <>
        {tab.id === 'rings' && <Rings demo={demo} userId={profile.id} />}
        {tab.id === 'post' && <Post demo={demo} profile={profile} draft={draft} update={setDraft} id={draftId}
          posted={() => { setDraftId(uuid()); setDraft(defaultDraft); location.hash = 'rings' }} />}
        {tab.id === 'explore' && <Explore demo={demo} profile={profile} draft={draft} draftId={draftId}
          prefill={next => { setDraft(next); location.hash = 'post' }} />}
        {tab.id === 'engine' && <Engine demo={demo} userId={profile.id} />}
        </>}
      </main>
      <nav aria-label="Main navigation">
        {tabs.map(({ id, label, icon: Icon }) => (
          <a key={id} href={'#' + id} aria-current={id === tab.id ? 'page' : undefined}>
            <span><Icon size={21} strokeWidth={1.8} /></span>{label}
          </a>
        ))}
      </nav>
    </div>
  )
}

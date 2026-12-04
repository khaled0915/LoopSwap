import { useEffect, useState, useSyncExternalStore } from 'react'
import { Braces, ChevronDown, Compass, Orbit, Plus, Repeat2 } from 'lucide-react'
import { PreviewScreen, Rings } from './Screens'

const tabs = [
  { id: 'rings', label: 'Rings', icon: Orbit },
  { id: 'post', label: 'Post', icon: Plus },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'engine', label: 'Engine & Demo', icon: Braces },
] as const

const personas = ['Khaled', 'Rafi', 'Nusrat', 'Tanvir']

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
  useEffect(() => {
    document.title = tab.label + ' · LoopSwap AIUB'
    window.scrollTo(0, 0)
  }, [tab])

  function switchPersona(name: string) {
    setPersona(name)
    try { sessionStorage.setItem('loopswap.persona', name) } catch { /* Session memory still works. */ }
  }

  return (
    <div className="app max-w-[414px] mx-auto min-h-[100dvh] overflow-x-hidden">
      <header>
        <div className="brand"><span className="mark"><Repeat2 size={23} /></span>LoopSwap</div>
        <label className="persona">
          <span className="status-dot" title="Local demo" />
          <select aria-label="Demo identity" value={persona} onChange={e => switchPersona(e.target.value)}>
            {personas.map(name => <option key={name}>{name}</option>)}
          </select>
          <ChevronDown size={13} aria-hidden="true" />
        </label>
      </header>
      <main aria-label={tab.label}>
        {tab.id === 'rings' ? <Rings /> : <PreviewScreen screen={tab.id} />}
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

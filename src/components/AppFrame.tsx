import { useSyncExternalStore, type ReactNode } from 'react'
import { Activity, Bell, Compass, House, PlusCircle, Repeat2, UserRound } from 'lucide-react'
import type { Demo } from '../lib/useDemoExchange'
import type { Route } from '../lib/navigation'

const tabs = [
  { page: 'home', label: 'Home', icon: House },
  { page: 'explore', label: 'Explore', icon: Compass },
  { page: 'create', label: 'Create', icon: PlusCircle },
  { page: 'activity', label: 'Activity', icon: Activity },
  { page: 'profile', label: 'Profile', icon: UserRound },
] as const

function subscribe(update: () => void) {
  window.addEventListener('online',update)
  window.addEventListener('offline',update)
  return () => { window.removeEventListener('online',update); window.removeEventListener('offline',update) }
}

export function AppFrame({ children, identity, connection, page, attention = 0 }: {
  children: ReactNode; identity?: ReactNode; connection?: Demo; page?: Route['page']; attention?: number
}) {
  const online = useSyncExternalStore(subscribe,() => navigator.onLine)
  const dbStatus = connection && (connection.source === 'Local demo' ? 'Local Fallback' : connection.readError ? 'Disconnected'
    : connection.ready ? 'Live DB' : 'Checking DB')
  const selected = page === 'engine' ? 'profile' : page === 'attention' ? 'activity' : page === 'leaderboard' ? undefined : page
  return <div className="app max-w-[414px] mx-auto min-h-[100dvh] overflow-x-hidden">
    <header><div className="brand">
      <span className="mark"><Repeat2 size={21} aria-hidden="true" /></span>
      <div className="brand-label"><span className="brand-name">LoopSwap <span className="aiub-tag">AIUB</span></span><div className="connection-status">
        {dbStatus && <span className="db-badge" data-source={dbStatus} role="status">{dbStatus}</span>}
        {!online && <span className="db-badge" data-source="Disconnected" role="status">Offline</span>}
      </div></div>
    </div>{page && <div className="header-actions">
      <a className="icon-link" href="#attention" aria-label={attention ? `Needs attention, ${attention} items` : 'Needs attention'}>
        <Bell size={20} aria-hidden="true" />{attention > 0 && <span className="bell-dot" aria-hidden="true" />}
      </a>{identity}
    </div>}</header>
    {children}
    {page && <nav aria-label="Main navigation">{tabs.map(({ page: tab,label,icon: Icon }) => <a key={tab} href={'#' + tab}
      aria-current={tab === selected ? 'page' : undefined}><span><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>{label}</a>)}</nav>}
  </div>
}

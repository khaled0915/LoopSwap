import { X } from 'lucide-react'
import type { Demo } from '../lib/useDemoExchange'

export function DemoFeedback({ demo }: { demo: Demo }) {
  return <>
    {demo.readError && <section className="notice" role="alert">
      <h2>{demo.guest ? 'Couldn’t refresh the demo' : 'Couldn’t load the skill exchange'}</h2><p>{demo.readError}</p>
      <div className="chips"><button onClick={demo.retry}>{demo.guest ? 'Retry' : 'Reconnect'}</button></div>
    </section>}
    {demo.error && <div className="error-toast">
      <p role="alert">{demo.error}</p>
      <button aria-label="Dismiss error" onClick={demo.dismiss}><X size={18} /></button>
    </div>}
  </>
}

export function LoadingScreen({ label }: { label: string }) {
  return <section role="status" aria-label={'Loading ' + label} className="skeleton">
    <span className="sr-only">Loading {label}…</span>
    <div aria-hidden="true" className="skeleton-title" />
    <div aria-hidden="true" className="skeleton-line" />
    <div aria-hidden="true" className="skeleton-card" />
  </section>
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { seed, transition, type Command, type ExchangeState } from './skillExchange'

// The guest demo lives in this browser only. It never contacts the server, so it also works offline.
type Snapshot = { revision: number; market: ExchangeState }
const storageKey = 'loopswap.market.v1'

function save(previous: Snapshot, market: ExchangeState): Snapshot {
  const saved = localStorage.getItem(storageKey)
  if (saved && (JSON.parse(saved) as Snapshot).revision !== previous.revision) {
    throw new Error('Another tab changed this demo. Check the refreshed demo and try again.')
  }
  const next = { revision: previous.revision + 1, market }
  localStorage.setItem(storageKey,JSON.stringify(next))
  return next
}

function load(): Snapshot {
  const saved = localStorage.getItem(storageKey)
  return saved ? JSON.parse(saved) as Snapshot : save({ revision: 0, market: seed() },seed())
}

export function useDemoExchange() {
  const [snapshot,setSnapshot] = useState<Snapshot>(() => ({ revision: 0, market: seed() }))
  const [error,setError] = useState('')
  const [readError,setReadError] = useState('')
  const latest = useRef(snapshot)
  const apply = useCallback((next: Snapshot) => {
    latest.current = next
    setSnapshot(next)
  },[])
  const refresh = useCallback(() => {
    try {
      const next = load()
      if (next.revision !== latest.current.revision) apply(next)
      setReadError('')
    } catch (e) { setReadError(e instanceof Error ? e.message : 'Could not load this demo.') }
  },[apply])

  useEffect(() => {
    refresh()
    window.addEventListener('focus',refresh)
    window.addEventListener('storage',refresh)
    return () => {
      window.removeEventListener('focus',refresh)
      window.removeEventListener('storage',refresh)
    }
  },[refresh])

  async function dispatch(command: Command) {
    if (!latest.current.revision) return false
    setError('')
    try {
      apply(save(latest.current,transition(latest.current.market,command)))
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.')
      refresh()
      return false
    }
  }
  const ready = !!snapshot.revision
  return { exchange: snapshot.market, ready, busy: false, error, readError, dispatch,
    dismiss: () => setError(''), retry: () => { setError(''); refresh() }, guest: true as const, canRunDemo: true, writable: ready }
}
export type Demo = ReturnType<typeof useDemoExchange> | ReturnType<typeof import('./useCampusExchange').useCampusExchange>

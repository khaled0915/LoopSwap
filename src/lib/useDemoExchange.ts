import { useCallback, useEffect, useRef, useState } from 'react'
import { seed, transition, type Command } from './skillExchange'
import { ConnectionError, isSupabaseConfigured, load, save, SupabaseQueryError, type Snapshot, type Source } from './supabase'

export function useDemoExchange() {
  const [source, setSource] = useState<Source>(() =>
    isSupabaseConfigured && sessionStorage.getItem('loopswap.source') !== 'Local demo' ? 'Supabase' : 'Local demo')
  const [snapshot, setSnapshot] = useState<Snapshot>(() => ({ revision: 0, market: seed() }))
  const confirmed = useRef(snapshot)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [busy, setBusy] = useState(false)
  const writing = useRef(false)
  const generation = useRef(0)
  const [attempt, setAttempt] = useState(0)
  const apply = useCallback((next: Snapshot) => {
    confirmed.current = next
    setSnapshot(next)
  }, [])
  const changeSource = useCallback((next: Source) => {
    generation.current++
    sessionStorage.setItem('loopswap.source', next)
    setReadError('')
    setSnapshot(prev => ({ ...prev, revision: 0 }))
    setSource(next)
  }, [])

  useEffect(() => {
    let active = true
    let reading = false
    let loaded = false
    const epoch = generation.current
    async function refresh() {
      if (reading || writing.current) return
      reading = true
      const before = confirmed.current
      try {
        const next = await load(source, source === 'Local demo' ? confirmed.current.market : undefined)
        if (!active || epoch !== generation.current || writing.current || confirmed.current !== before) return
        if (!loaded || next.revision >= confirmed.current.revision) apply(next)
        loaded = true
        setReadError('')
      } catch (e) {
        if (!active || epoch !== generation.current || writing.current || confirmed.current !== before) return
        if (source === 'Supabase' && e instanceof SupabaseQueryError) {
          changeSource('Local demo')
          if (!(e instanceof ConnectionError)) setError(e.message)
        } else setReadError(e instanceof Error ? e.message : 'Could not load this demo.')
      } finally { reading = false }
    }
    const update = () => { if (!document.hidden) void refresh() }
    void refresh()
    window.addEventListener('focus', update)
    window.addEventListener('offline', update)
    window.addEventListener('storage', update)
    const interval = window.setInterval(update, 5000)
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', update)
      window.removeEventListener('offline', update)
      window.removeEventListener('storage', update)
    }
  }, [source, attempt, apply, changeSource])

  async function dispatch(command: Command) {
    if (writing.current || !snapshot.revision) return false
    writing.current = true
    setBusy(true)
    setError('')
    try {
      apply(await save(source, snapshot, transition(snapshot.market, command), command.type === 'reset'))
      return true
    } catch (e) {
      if (e instanceof SupabaseQueryError && e.code === '40001') {
        setError('Another tab changed this demo. Check the refreshed demo and try again.')
        setAttempt(n => n + 1)
      } else if (source === 'Supabase' && e instanceof SupabaseQueryError) {
        setError(e instanceof ConnectionError
          ? 'Cloud save could not be confirmed. Check the ring after reconnecting.'
          : e.message)
        changeSource('Local demo')
      } else {
        setError(e instanceof Error ? e.message : 'Could not save. Please try again.')
        setAttempt(n => n + 1)
      }
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  function retry() {
    setError('')
    setReadError('')
    setAttempt(n => n + 1)
  }
  return { exchange: snapshot.market, ready: !!snapshot.revision, busy, source, error, readError, dispatch,
    dismiss: () => setError(''), changeSource, retry, guest: true as const, canRunDemo: true,
    writable: !!snapshot.revision && !busy }
}
export type Demo = ReturnType<typeof useDemoExchange> | ReturnType<typeof import('./useCampusExchange').useCampusExchange>

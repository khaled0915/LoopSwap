import { useEffect, useRef, useState } from 'react'
import { changeDemoQuickHelp, readDemoQuickHelp, seedQuickHelp, type DemoPersona, type DemoQuickHelpState } from './demoQuickHelp'
import type { QuickHelpCommand } from './quickHelpContract'
import type { QuickHelpConnection } from './useQuickHelp'

const storageKey = 'loopswap.guest.quickHelp.v1'

function readSaved(): DemoQuickHelpState | null {
  const stored = localStorage.getItem(storageKey)
  return stored ? JSON.parse(stored) as DemoQuickHelpState : null
}

export function useGuestQuickHelp(actor: DemoPersona): QuickHelpConnection & { reset: () => Promise<boolean>; demoState: DemoQuickHelpState } {
  const [state,setState] = useState(seedQuickHelp)
  const [ready,setReady] = useState(false)
  const [error,setError] = useState('')
  const [readError,setReadError] = useState('')
  const [busy,setBusy] = useState(false)
  const writing = useRef(false)

  function retry() {
    try {
      const saved = readSaved()
      if (saved) setState(saved)
      setReady(true)
      setReadError('')
    } catch { setReadError('This browser could not read the saved Quick Help demo.') }
  }

  useEffect(() => {
    retry()
    const refresh = (event: StorageEvent) => { if (event.key === storageKey) retry() }
    window.addEventListener('storage',refresh)
    return () => window.removeEventListener('storage',refresh)
  },[])

  async function write(change: (current: DemoQuickHelpState) => DemoQuickHelpState, reset = false) {
    if (writing.current || (!ready && !reset)) return false
    writing.current = true
    setBusy(true)
    setError('')
    try {
      const commit = () => {
        const current = reset ? state : readSaved() ?? state
        setState(current)
        const next = change(current)
        localStorage.setItem(storageKey,JSON.stringify(next))
        setState(next)
        setReady(true)
        setReadError('')
      }
      if (navigator.locks) await navigator.locks.request(storageKey,commit)
      else commit()
      return true
    } catch (failure) {
      setError(failure instanceof DOMException ? 'This browser could not save the Quick Help demo.'
        : failure instanceof Error ? failure.message : 'Could not save the demo.')
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return { snapshot: ready ? readDemoQuickHelp(state,actor) : undefined, demoState: state, ready, busy, writable: ready && !busy && !readError,
    error, readError, retry, dismiss: () => setError(''), reset: () => write(() => seedQuickHelp(),true),
    dispatch: (command: QuickHelpCommand) => write(current => changeDemoQuickHelp(current,actor,command)) }
}

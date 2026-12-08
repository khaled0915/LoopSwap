import { useEffect, useRef, useState } from 'react'
import { changeDemoProjects, readDemoProjects, seedProjects, type DemoPersona, type DemoProjectsState } from './demoProjects'
import type { ProjectCommand } from './projectContract'
import type { ProjectsConnection } from './useProjects'

const storageKey = 'loopswap.guest.projects.v2'

function readSaved(): DemoProjectsState | null {
  const stored = localStorage.getItem(storageKey)
  return stored ? JSON.parse(stored) as DemoProjectsState : null
}

export function useGuestProjects(actor: DemoPersona): ProjectsConnection & { reset: () => Promise<boolean>; demoState: DemoProjectsState } {
  const [state,setState] = useState(seedProjects)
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
    } catch { setReadError('This browser could not read the saved projects demo.') }
  }

  useEffect(() => {
    retry()
    const refresh = (event: StorageEvent) => { if (event.key === storageKey) retry() }
    window.addEventListener('storage',refresh)
    return () => window.removeEventListener('storage',refresh)
  },[])

  async function write(change: (current: DemoProjectsState) => DemoProjectsState, reset = false) {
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
      setError(failure instanceof DOMException ? 'This browser could not save the projects demo.'
        : failure instanceof Error ? failure.message : 'Could not save the demo.')
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return { snapshot: ready ? readDemoProjects(state,actor) : undefined, demoState: state, ready, busy, writable: ready && !busy && !readError,
    error, readError, retry, dismiss: () => setError(''), reset: () => write(() => seedProjects(),true),
    dispatch: (command: ProjectCommand) => write(current => changeDemoProjects(current,actor,command)) }
}

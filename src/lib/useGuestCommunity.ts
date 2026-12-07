import { useEffect, useMemo, useRef, useState } from 'react'
import { changeGuestCommunity, emptyGuestCommunity, readGuestCommunity, type GuestCommunityState, type GuestCommunityView } from './guestCommunity'
import type { CommunityCommand } from './communityContract'
import type { CommunityConnection } from './useCommunity'

const storageKey = 'loopswap.community.guest.v1'
let memoryState = emptyGuestCommunity()
let memoryOnly = false

function readSaved(): GuestCommunityState {
  try {
    const stored = localStorage.getItem(storageKey)
    if (stored) {
      const parsed = JSON.parse(stored) as GuestCommunityState
      if (Array.isArray(parsed.posts)) {
        memoryState = parsed
        memoryOnly = false
        return parsed
      }
    }
    return memoryOnly ? memoryState : emptyGuestCommunity()
  } catch { /* Memory keeps this tab usable when browser storage is unavailable. */ }
  return memoryState
}

function persist(state: GuestCommunityState) {
  memoryState = state
  try {
    localStorage.setItem(storageKey,JSON.stringify(state))
    memoryOnly = false
  } catch {
    memoryOnly = true
  }
}

export function useGuestCommunity(actor: string, view: GuestCommunityView, enabled = true): CommunityConnection {
  const [state,setState] = useState(() => enabled ? readSaved() : emptyGuestCommunity())
  const [ready,setReady] = useState(false)
  const [error,setError] = useState('')
  const [readError,setReadError] = useState('')
  const [busy,setBusy] = useState(false)
  const writing = useRef(false)

  function retry() {
    setState(readSaved())
    setReady(true)
    setReadError('')
  }

  useEffect(() => {
    if (!enabled) return
    retry()
    const refresh = (event: StorageEvent) => { if (event.key === storageKey) retry() }
    window.addEventListener('storage',refresh)
    return () => window.removeEventListener('storage',refresh)
  },[enabled])

  async function write(change: (current: GuestCommunityState) => GuestCommunityState) {
    if (!enabled || writing.current || !ready) return false
    writing.current = true
    setBusy(true)
    setError('')
    try {
      const commit = () => {
        const next = change(readSaved())
        persist(next)
        setState(next)
        setReady(true)
        setReadError('')
      }
      if (navigator.locks) await navigator.locks.request(storageKey,commit)
      else commit()
      return true
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the community post.')
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  const snapshot = useMemo(() => enabled && ready ? readGuestCommunity(state,actor,view) : undefined,[enabled,ready,state,actor,view])
  return { snapshot, ready, busy, writable: ready && !busy && !readError, error, readError, retry,
    dismiss: () => setError(''), dispatch: (command: CommunityCommand) => write(current => changeGuestCommunity(current,actor,command)) }
}

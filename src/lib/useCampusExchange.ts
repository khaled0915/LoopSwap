import { useCallback, useEffect, useRef, useState } from 'react'
import { emptyExchange, type CampusSnapshot } from './campusContract'
import { uuid, type Command } from './skillExchange'

class CampusError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

type Change = Command | { type: 'profile'; name: string }

async function request(token: string, change?: { command: Change; requestId: string }): Promise<CampusSnapshot> {
  const response = await fetch('/api/skill-exchange', {
    method: change ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + token, ...(change ? { 'Content-Type': 'application/json' } : {}) },
    body: change && JSON.stringify(change),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new CampusError(503, 'The campus skill exchange is unavailable.')
  }
  const data = await response.json()
  if (!response.ok) throw new CampusError(response.status, data.error ?? 'The skill exchange request failed.')
  return data as CampusSnapshot
}

export function useCampusExchange(token: string) {
  const [snapshot,setSnapshot] = useState<CampusSnapshot>()
  const [error,setError] = useState('')
  const [readError,setReadError] = useState('')
  const [busy,setBusy] = useState(false)
  const writing = useRef(false)
  const version = useRef(0)
  const pending = useRef(new Map<string,string>())
  const [attempt,setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let reading = false
    async function refresh() {
      if (reading || writing.current) return
      reading = true
      const started = version.current
      try {
        const next = await request(token)
        if (!active || started !== version.current || writing.current) return
        setSnapshot(next)
        setReadError('')
      } catch (e) {
        if (active && started === version.current && !writing.current) {
          setReadError(e instanceof CampusError ? e.message : 'Connection lost. Reconnect to the skill exchange.')
        }
      } finally { reading = false }
    }
    const update = () => { if (!document.hidden) void refresh() }
    const offline = () => {
      version.current++
      setReadError('Connection lost. Reconnect to the skill exchange.')
    }
    void refresh()
    const timer = window.setInterval(update, 5000)
    window.addEventListener('focus',update)
    window.addEventListener('online',update)
    window.addEventListener('offline',offline)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus',update)
      window.removeEventListener('online',update)
      window.removeEventListener('offline',offline)
    }
  },[token,attempt])

  const retry = useCallback(() => {
    setError('')
    setAttempt(n => n + 1)
  },[])

  async function dispatch(command: Change) {
    if (writing.current || !snapshot || readError) return false
    writing.current = true
    version.current++
    setBusy(true)
    setError('')
    const signature = JSON.stringify(command)
    const requestId = pending.current.get(signature) ?? uuid()
    pending.current.set(signature,requestId)
    try {
      setSnapshot(await request(token,{ command, requestId }))
      pending.current.delete(signature)
      setReadError('')
      return true
    } catch (e) {
      if (e instanceof CampusError && e.status >= 400 && e.status < 500) {
        pending.current.delete(signature)
        setError(e.message)
        setAttempt(n => n + 1)
      } else {
        setReadError('Connection lost. Reconnect before sending another change.')
        setError('The save could not be confirmed. Reconnect and check before trying again.')
      }
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  return { profile: snapshot?.profile, exchange: snapshot?.market ?? emptyExchange,
    source: 'Supabase' as const, ready: !!snapshot, busy, writable: !!snapshot && !busy && !readError,
    error, readError, dispatch, retry, dismiss: () => setError(''),
    guest: false as const, canRunDemo: snapshot?.workspace === 'showcase' }
}

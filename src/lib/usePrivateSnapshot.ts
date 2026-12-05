import { useCallback, useEffect, useRef, useState } from 'react'
import { uuid } from './skillExchange'

class SnapshotError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

type SnapshotApi = { path: string; unavailable: string; failure: string; area: string }

async function request<Snapshot>(api: SnapshotApi, token: string, change?: { command: unknown; requestId: string }): Promise<Snapshot> {
  const response = await fetch(api.path, {
    method: change ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + token, ...(change ? { 'Content-Type': 'application/json' } : {}) },
    body: change && JSON.stringify(change),
  })
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new SnapshotError(503,api.unavailable)
  }
  const data = await response.json()
  if (!response.ok) throw new SnapshotError(response.status,data.error ?? api.failure)
  return data as Snapshot
}

export function usePrivateSnapshot<Snapshot, Change>(api: SnapshotApi, token: string, enabled = true) {
  const [snapshot,setSnapshot] = useState<Snapshot>()
  const [error,setError] = useState('')
  const [readError,setReadError] = useState('')
  const [busy,setBusy] = useState(false)
  const writing = useRef(false)
  const version = useRef(0)
  const pending = useRef(new Map<string,string>())
  const [attempt,setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) return
    let active = true
    let reading = false
    async function refresh() {
      if (reading || writing.current) return
      reading = true
      const started = version.current
      try {
        const next = await request<Snapshot>(api,token)
        if (!active || started !== version.current || writing.current) return
        setSnapshot(next)
        setReadError('')
      } catch (e) {
        if (active && started === version.current && !writing.current) {
          setReadError(e instanceof SnapshotError ? e.message : 'Connection lost. Reconnect to ' + api.area + '.')
        }
      } finally { reading = false }
    }
    const update = () => { if (!document.hidden) void refresh() }
    const offline = () => {
      version.current++
      setReadError('Connection lost. Reconnect to ' + api.area + '.')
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
  },[api,token,attempt,enabled])

  const retry = useCallback(() => {
    setError('')
    setAttempt(n => n + 1)
  },[])

  async function dispatch(command: Change, persistedRequestId?: string) {
    if (writing.current || !snapshot || readError) return false
    writing.current = true
    version.current++
    setBusy(true)
    setError('')
    const signature = JSON.stringify(command)
    const requestId = persistedRequestId ?? pending.current.get(signature) ?? uuid()
    pending.current.set(signature,requestId)
    try {
      setSnapshot(await request<Snapshot>(api,token,{ command, requestId }))
      pending.current.delete(signature)
      setReadError('')
      return true
    } catch (e) {
      if (e instanceof SnapshotError && e.status >= 400 && e.status < 500) {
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
  return { snapshot, ready: !!snapshot, busy, writable: !!snapshot && !busy && !readError,
    error, readError, dispatch, retry, dismiss: () => setError('') }
}

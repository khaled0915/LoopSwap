import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { accountClient } from './supabase'

export function useAccount() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(!!accountClient)
  const [recovery, setRecovery] = useState(location.pathname === '/auth/recovery')
  const [recoveryUserId, setRecoveryUserId] = useState<string>()
  useEffect(() => {
    if (!accountClient) return
    const { data: { subscription } } = accountClient.auth.onAuthStateChange((event, next) => {
      setSession(next)
      setLoading(false)
      if (event === 'PASSWORD_RECOVERY' && next) {
        setRecoveryUserId(next.user.id)
        setRecovery(true)
      }
      if (event === 'SIGNED_OUT') setRecoveryUserId(undefined)
    })
    return () => subscription.unsubscribe()
  }, [])

  function leaveRecovery() {
    history.replaceState(null,'','/')
    setRecoveryUserId(undefined)
    setRecovery(false)
  }

  return { session, loading, recovery, recoveryReady: !!recoveryUserId && session?.user.id === recoveryUserId, leaveRecovery }
}

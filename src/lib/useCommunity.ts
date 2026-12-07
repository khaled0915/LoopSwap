import { useMemo } from 'react'
import type { CommunityCommand, CommunitySnapshot } from './communityContract'
import type { CommunitySection } from './navigation'
import { useGuestCommunity } from './useGuestCommunity'
import { usePrivateSnapshot } from './usePrivateSnapshot'

export type CommunityViewSnapshot = Omit<CommunitySnapshot,'workspace'> & { workspace: CommunitySnapshot['workspace'] | 'guest' }
export type CommunityConnection = {
  snapshot?: CommunityViewSnapshot
  ready: boolean
  busy: boolean
  writable: boolean
  error: string
  readError: string
  retry: () => void
  dismiss: () => void
  dispatch: (command: CommunityCommand, persistedRequestId?: string) => Promise<boolean>
}

export function useCommunity({ token, actor, page, item, section }: {
  token?: string; actor: string; page: 'create' | 'explore' | 'activity'; item?: string; section?: CommunitySection
}): CommunityConnection {
  const query = page === 'explore' && item ? '?post=' + encodeURIComponent(item)
    : page === 'activity' ? '?mine=' + (section ?? 'posts') : ''
  const api = useMemo(() => ({
    path: '/api/community' + query,
    area: 'Community Board',
    unavailable: 'Community Board is unavailable.',
    failure: 'The Community Board request failed.',
  }),[query])
  const signed = usePrivateSnapshot<CommunitySnapshot,CommunityCommand>(api,token ?? '',!!token)
  const view = useMemo(() => page === 'explore' && item ? { kind: 'detail' as const, postId: item }
    : page === 'activity' ? { kind: 'activity' as const, mine: section ?? 'posts' }
    : { kind: 'feed' as const },[page,item,section])
  const guest = useGuestCommunity(actor,view,!token)
  return token ? signed : guest
}

import { emptyExchange, type CampusSnapshot } from './campusContract'
import type { Command } from './skillExchange'
import type { ProfileUpdate } from './profileDetails'
import { usePrivateSnapshot } from './usePrivateSnapshot'

const api = {
  path: '/api/skill-exchange',
  area: 'the skill exchange',
  unavailable: 'The campus skill exchange is unavailable.',
  failure: 'The skill exchange request failed.',
}

export function useCampusExchange(token: string) {
  const { snapshot, ...connection } = usePrivateSnapshot<CampusSnapshot, Command | ProfileUpdate | { type: 'profile'; name: string }>(api,token)
  return {
    ...connection, profile: snapshot?.profile, exchange: snapshot?.market ?? emptyExchange,
    source: 'Supabase' as const, guest: false as const, canRunDemo: snapshot?.workspace === 'showcase',
  }
}

import type { ExchangeState, Profile } from './skillExchange.js'

export interface CampusSnapshot {
  profile: Profile | null
  workspace: 'campus' | 'showcase'
  market: ExchangeState
}

export const emptyExchange: ExchangeState = { profiles: [], intents: [], rings: [] }

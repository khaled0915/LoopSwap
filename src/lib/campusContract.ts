import type { ExchangeState } from './skillExchange.js'
import type { StudentProfile } from './profileDetails.js'

export interface CampusSnapshot {
  profile: StudentProfile | null
  workspace: 'campus' | 'showcase'
  market: ExchangeState
}

export const emptyExchange: ExchangeState = { profiles: [], intents: [], rings: [] }

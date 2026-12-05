import type { QuickHelpCommand, QuickHelpSnapshot } from './quickHelpContract'
import { usePrivateSnapshot } from './usePrivateSnapshot'

const api = {
  path: '/api/quick-help',
  area: 'Quick Help',
  unavailable: 'Quick Help is unavailable.',
  failure: 'The Quick Help request failed.',
}

export function useQuickHelp(token: string) {
  return usePrivateSnapshot<QuickHelpSnapshot, QuickHelpCommand>(api,token)
}

export type QuickHelpConnection = ReturnType<typeof useQuickHelp>

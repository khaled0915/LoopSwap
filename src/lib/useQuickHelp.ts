import type { QuickHelpCommand, QuickHelpSnapshot } from './quickHelpContract'
import { usePrivateSnapshot } from './usePrivateSnapshot'

const api = {
  path: '/api/quick-help',
  area: 'Quick Help',
  unavailable: 'Quick Help is unavailable.',
  failure: 'The Quick Help request failed.',
}

export function useQuickHelp(token: string, enabled: boolean) {
  return usePrivateSnapshot<QuickHelpSnapshot, QuickHelpCommand>(api,token,enabled)
}

export type QuickHelpConnection = Omit<ReturnType<typeof useQuickHelp>, 'snapshot'> & {
  snapshot?: Pick<QuickHelpSnapshot, 'requests' | 'availability' | 'discovery' | 'notifications'>
}

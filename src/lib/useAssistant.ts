import type { AssistantCommand, AssistantSnapshot } from './assistantContract'
import { usePrivateSnapshot } from './usePrivateSnapshot'

const api = {
  path: '/api/assistant',
  area: 'copilot',
  unavailable: 'The copilot is unavailable.',
  failure: 'The copilot request failed.',
}

export function useAssistant(token: string, enabled: boolean) {
  return usePrivateSnapshot<AssistantSnapshot, AssistantCommand>(api,token,enabled)
}

// LoopSwap AI Copilot — shared client/server/demo contract.
// The copilot composes text for every service and discovers real opportunities.
// Hard invariant: every reference in a reply must come from real platform data —
// the server validates ids against fetched rows and drops anything else.

export type AssistantRefKind = 'project' | 'community' | 'exchange' | 'quick-help'

export type AssistantRef = {
  kind: AssistantRefKind
  id: string
  label: string
  href: string
}

export type AssistantDraft = {
  service: 'exchange' | 'quick-help' | 'community' | 'projects'
  label: string
  text: string
}

export type AssistantMessage = {
  id: string
  role: 'user' | 'assistant'
  body: string
  refs: AssistantRef[]
  draft?: AssistantDraft
  createdAt: string
}

export type AssistantSnapshot = {
  messages: AssistantMessage[]
  suggestions: string[]
  remainingToday: number
}

export type AssistantCommand = { type: 'send'; body: string }

export const assistantDailyLimit = 20

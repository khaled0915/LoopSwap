import type { QuickHelpSession } from './quickHelpContract.js'
import { ApiError } from './requestInput.js'

const steps = {
  startSession: { from: 'scheduled', to: 'in_progress', event: 'started', role: 'either' },
  markHelpProvided: { from: 'in_progress', to: 'help_provided', event: 'help_provided', role: 'helper' },
  confirmResolved: { from: 'help_provided', to: 'resolved', event: 'resolved', role: 'requester' },
  requestMoreHelp: { from: 'help_provided', to: 'in_progress', event: 'needs_more_help', role: 'requester' },
} as const

export function quickHelpStep(action: keyof typeof steps, status: QuickHelpSession['status'], requester: boolean) {
  const step = steps[action]
  const role = requester ? 'requester' : 'helper'
  if (step.role !== 'either' && step.role !== role) throw new ApiError(403,'This action is for the ' + step.role + '.')
  if (step.from !== status) throw new ApiError(409,'This action is unavailable at the current session stage.')
  return step
}

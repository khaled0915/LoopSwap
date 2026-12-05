import type { CampusSnapshot } from './campusContract.js'

export type MeetingMode = 'online' | 'campus'
export type QuickHelpAvailability = {
  topic: string
  courseCode: string | null
  meetingMode: MeetingMode
  availableFrom: string
  availableUntil: string
}

export type QuickHelpDraft = QuickHelpAvailability & {
  title: string
  description: string
  urgency: 'normal' | 'urgent'
  durationMins: 10 | 15 | 20
}

export type QuickHelpCommand =
  | { type: 'createRequest'; helpRequestId: string; request: QuickHelpDraft }
  | { type: 'setAvailability'; availability: QuickHelpAvailability }
  | { type: 'claimRequest'; helpRequestId: string }
  | { type: 'acceptClaim' | 'declineClaim'; helpRequestId: string; claimId: string }

export type QuickHelpRequestView = Omit<QuickHelpDraft, 'description'> & {
  id: string
  requesterId: string
  requesterName: string
  description: string | null
  status: 'open' | 'claimed' | 'accepted' | 'expired'
  claim: { id: string; helperId: string; status: 'pending' | 'accepted' } | null
}

export type QuickHelpSnapshot = {
  workspace: CampusSnapshot['workspace']
  requests: QuickHelpRequestView[]
  availability: QuickHelpAvailability[]
}

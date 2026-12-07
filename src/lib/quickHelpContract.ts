import type { CampusSnapshot } from './campusContract.js'
import type { ChatMessage, Meetup, MeetupDraft } from './skillExchange.js'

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

type SessionTarget = { helpRequestId: string; claimId: string }

export type QuickHelpSessionCommand = SessionTarget & (
  | { type: 'proposeMeetup'; meetup: MeetupDraft }
  | { type: 'confirmMeetup'; meetupId: string }
  | { type: 'sendMessage'; text: string }
  | { type: 'relayHelp'; note: string }
  | { type: 'startSession' | 'markHelpProvided' | 'confirmResolved' | 'requestMoreHelp' }
)

export type QuickHelpCommand =
  | { type: 'createRequest'; helpRequestId: string; request: QuickHelpDraft }
  | { type: 'setAvailability'; availability: QuickHelpAvailability }
  | { type: 'claimRequest'; helpRequestId: string }
  | { type: 'cancelRequest'; helpRequestId: string }
  | ({ type: 'acceptClaim' } & SessionTarget)
  | ({ type: 'declineClaim' } & SessionTarget)
  | QuickHelpSessionCommand

export type QuickHelpEvent = 'created' | 'claimed' | 'accepted' | 'declined' | 'meetup_proposed'
  | 'scheduled' | 'started' | 'help_provided' | 'needs_more_help' | 'resolved' | 'relayed' | 'cancelled'

export type QuickHelpSession = {
  status: 'awaiting_meetup' | 'scheduled' | 'in_progress' | 'help_provided' | 'resolved' | 'relayed' | 'cancelled'
  meetup: Meetup | null
  sharedWindow: Pick<QuickHelpAvailability, 'availableFrom' | 'availableUntil'> | null
  messages: ChatMessage[]
  history: { id: string; type: QuickHelpEvent; at: string; note: string | null }[]
}

export type QuickHelpPastSession = { claimId: string; helperName: string; helperProgram?: string | null;
  helperFaculty?: string | null; session: QuickHelpSession }

export type QuickHelpRequestView = Omit<QuickHelpDraft, 'description'> & {
  id: string
  requesterId: string
  requesterName: string
  requesterProgram?: string | null
  requesterFaculty?: string | null
  description: string | null
  status: 'open' | 'claimed' | 'accepted' | 'expired' | 'resolved' | 'cancelled'
  canClaim: boolean
  relayed: boolean
  handoffNote: string | null
  claim: { id: string; helperId: string; helperName: string; helperProgram?: string | null;
    helperFaculty?: string | null; status: 'pending' | 'accepted' } | null
  recommendations: { id: string; name: string; program?: string | null; faculty?: string | null; reasons: string[] }[]
  session: QuickHelpSession | null
  pastSessions: QuickHelpPastSession[]
}

export type QuickHelpSnapshot = {
  workspace: CampusSnapshot['workspace']
  requests: QuickHelpRequestView[]
  availability: QuickHelpAvailability[]
  discovery?: QuickHelpSummary[]
}

export type QuickHelpSummary = Pick<QuickHelpRequestView, 'id' | 'title' | 'requesterName' | 'requesterProgram' |
  'requesterFaculty' | 'topic' | 'courseCode' | 'urgency' | 'durationMins' | 'meetingMode' | 'availableFrom' |
  'availableUntil' | 'canClaim'>

export function quickHelpSummary({ id, title, requesterName, requesterProgram, requesterFaculty, topic, courseCode,
  urgency, durationMins, meetingMode, availableFrom, availableUntil, canClaim }: QuickHelpSummary): QuickHelpSummary {
  return { id, title, requesterName, requesterProgram, requesterFaculty, topic, courseCode, urgency, durationMins,
    meetingMode, availableFrom, availableUntil, canClaim }
}

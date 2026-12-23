import type { CampusSnapshot } from './campusContract.js'
import type { ChatMessage, Meetup, MeetupDraft } from './skillExchange.js'

export type MeetingMode = 'online' | 'campus'
export type CompensationPreference = 'free' | 'paid' | 'either'
export type HelperMode = 'volunteer' | 'paid' | 'both'

export type QuickHelpAvailability = {
  topic: string
  courseCode: string | null
  meetingMode: MeetingMode
  availableFrom: string
  availableUntil: string
  helpMode: HelperMode
  defaultRateBdt: number | null;
  description?: string; paused?: boolean }

export type QuickHelpDraft = QuickHelpAvailability & {
  title: string
  description: string
  urgency: 'normal' | 'urgent'
  durationMins: 10 | 15 | 20
  compensation: CompensationPreference
  maxBudgetBdt: number | null
}

export type HelperRecommendation = { id: string; name: string; program?: string | null; faculty?: string | null; university?: string | null;
  reasons: string[]; helpMode: HelperMode; defaultRateBdt: number | null; semantic: boolean;
  explanation: string | null; tier: 'best' | 'related' }

// 'queued' is only ever a derived display state: stored rows are 'pending' until answered,
// and their position in the queue comes from comparing the window with the current time.
export type InvitationStatus = 'queued' | 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled'
export type InvitationWindow = 15 | 30 | 60
export type QuickHelpInvitation = { id: string; helperId: string; helperName: string; helperProgram?: string | null;
  helperFaculty?: string | null; helperUniversity?: string | null; position: number; status: InvitationStatus; respondBy: string }

type SessionTarget = { helpRequestId: string; claimId: string }

export type QuickHelpSessionCommand = SessionTarget & (
  | { type: 'proposeMeetup'; meetup: MeetupDraft }
  | { type: 'confirmMeetup'; meetupId: string }
  | { type: 'sendMessage'; text: string }
  | { type: 'relayHelp'; note: string }
  | { type: 'startSession' | 'markHelpProvided' | 'confirmResolved' | 'requestMoreHelp' }
  | { type: 'proposeFeeRevision'; feeBdt: number }
  | { type: 'confirmFeeRevision' | 'declineFeeRevision' }
)

export type QuickHelpCommand =
  | { type: 'createRequest'; helpRequestId: string; request: QuickHelpDraft }
  | { type: 'setAvailability'; availability: QuickHelpAvailability }
  | { type: 'readNotifications' }
  | { type: 'offerHelp'; helpRequestId: string; proposedFeeBdt: number | null }
  | { type: 'acceptOffer'; helpRequestId: string; studentId: string }
  | { type: 'rejectOffer'; helpRequestId: string; studentId: string }
  | { type: 'claimRequest'; helpRequestId: string; proposedFeeBdt: number | null }
  | { type: 'cancelRequest'; helpRequestId: string }
  | { type: 'inviteHelpers'; helpRequestId: string; helperIds: string[]; responseMins: InvitationWindow }
  | { type: 'declineInvitation'; helpRequestId: string }
  | ({ type: 'acceptClaim' } & SessionTarget)
  | ({ type: 'declineClaim' } & SessionTarget)
  | QuickHelpSessionCommand

export type QuickHelpEvent = 'created' | 'claimed' | 'accepted' | 'declined' | 'meetup_proposed'
  | 'scheduled' | 'started' | 'help_provided' | 'needs_more_help' | 'resolved' | 'relayed' | 'cancelled'
  | 'fee_revision_proposed' | 'fee_revision_confirmed' | 'fee_revision_declined'

export type QuickHelpSession = {
  status: 'awaiting_meetup' | 'scheduled' | 'in_progress' | 'help_provided' | 'resolved' | 'relayed' | 'cancelled'
  meetup: Meetup | null
  sharedWindow: Pick<QuickHelpAvailability, 'availableFrom' | 'availableUntil'> | null
  messages: ChatMessage[]
  history: { id: string; type: QuickHelpEvent; at: string; note: string | null }[]
}

export type QuickHelpPastSession = { claimId: string; helperName: string; helperProgram?: string | null;
  helperFaculty?: string | null; helperUniversity?: string | null; session: QuickHelpSession }

export type QuickHelpRequestView = Omit<QuickHelpDraft, 'description'> & {
  id: string
  requesterId: string
  requesterName: string
  requesterProgram?: string | null
  requesterFaculty?: string | null
  requesterUniversity?: string | null
  description: string | null
  status: 'open' | 'claimed' | 'accepted' | 'expired' | 'resolved' | 'cancelled'
  canClaim: boolean
  relayed: boolean
  handoffNote: string | null
  compensation: CompensationPreference
  maxBudgetBdt: number | null
  claim: { id: string; helperId: string; helperName: string; helperProgram?: string | null;
    helperFaculty?: string | null; helperUniversity?: string | null; status: 'pending' | 'accepted';
    proposedFeeBdt: number | null; agreedFeeBdt: number | null; feeAgreedAt: string | null;
    feeRevisionBdt: number | null; feeRevisionBy: string | null } | null
  recommendations: HelperRecommendation[]
  // Everyone the requester invited, in priority order. Exactly one is active at a time;
  // the rest are queued behind it. Empty for every other viewer.
  invitations: QuickHelpInvitation[]
  // The viewer's own invitation to help with this request, if any.
  invitation: Pick<QuickHelpInvitation, 'id' | 'status' | 'respondBy'> | null
  // Community fallback: offers for the requester, the viewer's own offer, and whether the
  // viewer can submit one right now.
  offers?: QuickHelpOffer[]
  myOffer?: { proposedFeeBdt: number | null; status: QuickHelpOffer['status'] } | null
  canOffer?: boolean
  session: QuickHelpSession | null
  pastSessions: QuickHelpPastSession[]
}

// A community offer on a request that fell back to open visibility because no registered
// helper matches. Separate workflow from invitations: students offer, the requester picks.
export type QuickHelpOffer = {
  studentId: string
  studentName: string
  studentProgram: string | null
  studentFaculty: string | null
  studentUniversity?: string | null
  studentSkills: string[]
  proposedFeeBdt: number | null
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled'
  createdAt: string
}

// A persistent record of something that happened, delivered once deliver_after passes.
// Unlike attention items these survive state changes, so the feed is honest history.
export type QuickHelpNotification = {
  id: string
  helpRequestId: string
  kind: 'invitation' | 'accepted' | 'declined' | 'offer' | 'offer_accepted'
  title: string
  body: string
  createdAt: string
  read: boolean
}

export type QuickHelpSnapshot = {
  workspace: CampusSnapshot['workspace']
  requests: QuickHelpRequestView[]
  availability: QuickHelpAvailability[]
  discovery?: QuickHelpSummary[]
  notifications?: QuickHelpNotification[]
}

export type QuickHelpSummary = Pick<QuickHelpRequestView, 'id' | 'title' | 'requesterName' | 'requesterProgram' |
  'requesterFaculty' | 'requesterUniversity' | 'topic' | 'courseCode' | 'urgency' | 'durationMins' | 'meetingMode' | 'availableFrom' |
  'availableUntil' | 'canClaim' | 'compensation' | 'maxBudgetBdt' | 'invitation' | 'canOffer' | 'myOffer'>

export function quickHelpSummary({ id, title, requesterName, requesterProgram, requesterFaculty, requesterUniversity, topic, courseCode,
  urgency, durationMins, meetingMode, availableFrom, availableUntil, canClaim, compensation, maxBudgetBdt, invitation,
  canOffer, myOffer }: QuickHelpSummary): QuickHelpSummary {
  return { id, title, requesterName, requesterProgram, requesterFaculty, requesterUniversity, topic, courseCode, urgency, durationMins,
    meetingMode, availableFrom, availableUntil, canClaim, compensation, maxBudgetBdt, invitation, canOffer, myOffer }
}

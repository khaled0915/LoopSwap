import type { CampusSnapshot } from './campusContract.js'
import type { ChatMessage } from './skillExchange.js'

export const projectCategories = ['Academic Project','Research','Hackathon','Competition','Startup','Other'] as const
export type ProjectCategory = typeof projectCategories[number]
export type ProjectStatus = 'open' | 'team_full' | 'closed' | 'completed'
export type ApplicationStatus = 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'removed'
export type CollaborationMode = 'on campus' | 'online' | 'either'

export const projectLimits = {
  title: [5,80], description: [10,1500], objectives: [2,600], contribution: [2,300],
  experience: [2,400], motivation: [2,400], availabilityText: [2,120], duration: [2,60],
  skill: 40, skills: 6, role: 40, roles: 4, teamSize: [2,8], message: 1000,
} as const

export type ProjectDraft = {
  title: string
  description: string
  category: ProjectCategory
  objectives: string
  requiredSkills: string[]
  desiredRoles: string[]
  maxTeamSize: number
  duration: string
  availability: string
  collaboration: CollaborationMode
}

export type ApplicationDraft = {
  skills: string[]
  contribution: string
  experience: string
  availability: string
  motivation: string
}

export type ProjectCommand =
  | { type: 'createPost'; projectId: string; post: ProjectDraft }
  | { type: 'setStatus'; projectId: string; status: 'open' | 'closed' | 'completed' }
  | { type: 'apply'; projectId: string; application: ApplicationDraft }
  | { type: 'withdrawApplication'; projectId: string }
  | { type: 'acceptApplication' | 'rejectApplication'; projectId: string; applicantId: string }
  | { type: 'removeMember'; projectId: string; memberId: string }
  | { type: 'sendMessage'; projectId: string; text: string }
  | { type: 'readNotifications' }

// AI compatibility verdict for one application. Score is 0-100, explanation is honest about
// what the applicant actually wrote — the AI never invents qualifications.
export type Compatibility = { score: number; explanation: string; matchedSkills: string[]; complementarySkills: string[] }

export type ApplicationView = ApplicationDraft & {
  applicantId: string
  applicantName: string
  applicantProgram: string | null
  applicantFaculty: string | null
  applicantUniversity: string | null
  profileSkills: string[]
  status: ApplicationStatus
  compatibility: Compatibility | null
  createdAt: string
}

export type TeamMember = {
  id: string
  name: string
  program: string | null
  faculty: string | null
  university: string | null
  skills: string[]
  owner: boolean
  joinedAt: string
}

export type ProjectView = ProjectDraft & {
  id: string
  ownerId: string
  ownerName: string
  ownerProgram: string | null
  ownerFaculty: string | null
  ownerUniversity: string | null
  ownerSkills: string[]
  status: ProjectStatus
  members: TeamMember[]
  openSeats: number
  // Owner-only: every application ever made, newest first. Empty for everyone else.
  applications: ApplicationView[]
  // The viewer's own application, whatever their role. Null when they never applied.
  myApplication: Pick<ApplicationView, 'status' | 'skills' | 'contribution' | 'experience' | 'availability' | 'motivation' | 'compatibility' | 'createdAt'> | null
  canApply: boolean
  // Member-only (owner counts as a member): the private team conversation.
  messages: (ChatMessage & { authorName?: string })[]
  member: boolean
  createdAt: string
  // Explore guidance: deterministic fit plus the AI's semantic read of the project,
  // when available. Advisory only — students still read and decide.
  fit: { matchedSkills: string[]; missingSkills: string[]; complementary: boolean; explanation: string | null } | null
}

export type ProjectNotification = {
  id: string
  projectId: string
  kind: 'application' | 'accepted' | 'rejected' | 'removed' | 'team_full'
  title: string
  body: string
  createdAt: string
  read: boolean
}

export type ProjectsSnapshot = {
  workspace: CampusSnapshot['workspace']
  projects: ProjectView[]
  notifications?: ProjectNotification[]
}

export function projectSummary(view: ProjectView) {
  return { id: view.id, title: view.title, category: view.category, ownerName: view.ownerName,
    ownerProgram: view.ownerProgram, ownerFaculty: view.ownerFaculty, ownerUniversity: view.ownerUniversity, requiredSkills: view.requiredSkills,
    desiredRoles: view.desiredRoles, maxTeamSize: view.maxTeamSize, openSeats: view.openSeats,
    status: view.status, duration: view.duration, collaboration: view.collaboration, createdAt: view.createdAt,
    fit: view.fit }
}
export type ProjectSummary = ReturnType<typeof projectSummary>

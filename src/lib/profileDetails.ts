import type { Profile } from './skillExchange.js'

export type ProfileDetails = {
  studentId: string
  department: string
  batch?: string
  // Self-declared and never checked. Empty on profiles saved before the field existed.
  university: string
  // From the AIUB list for AIUB students, free text for everyone else. Faculty is AIUB only.
  faculty: string
  program: string
  teachSkills: string[]
  learnSkills: string[]
  courses: string[]
  helpTopics: string[]
  availability: string
  meetingPreference: 'either' | 'campus' | 'online'
  showOnLeaderboard: boolean
}

export type ProfileUpdate = { type: 'updateProfile'; name: string; details: ProfileDetails }
export type StudentProfile = Profile & { details?: ProfileDetails }

export const emptyProfileDetails: ProfileDetails = {
  studentId: '', department: '', university: '', faculty: '', program: '', teachSkills: [], learnSkills: [], courses: [], helpTopics: [],
  availability: '', meetingPreference: 'either', showOnLeaderboard: true,
}

export const meetingPreferences = { either: 'Online or on campus', campus: 'On campus', online: 'Online' } as const

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0,2).map(part => Array.from(part)[0]).join('').toUpperCase() || '?'
}

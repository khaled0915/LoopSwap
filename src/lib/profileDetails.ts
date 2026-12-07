import type { Profile } from './skillExchange.js'

export type ProfileDetails = {
  studentId: string
  department: string
  batch?: string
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
  studentId: '', department: '', faculty: '', program: '', teachSkills: [], learnSkills: [], courses: [], helpTopics: [],
  availability: '', meetingPreference: 'either', showOnLeaderboard: true,
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0,2).map(part => Array.from(part)[0]).join('').toUpperCase() || '?'
}

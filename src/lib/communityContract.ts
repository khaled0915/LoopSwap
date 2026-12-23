import type { CampusSnapshot } from './campusContract.js'

export const communityCategories = [
  'Academic Course',
  'Programming and Technology',
  'Business and Finance',
  'Engineering and Architecture',
  'Health and Life Sciences',
  'Mathematics and Science',
  'Languages and Writing',
  'Design and Creativity',
  'Marketing and Management',
  'Research and Projects',
  'Career and Professional Development',
  'General Discussion',
  'Other',
] as const
export const academicCourseCategory = 'Academic Course'
export type CommunityCategory = typeof communityCategories[number]
export type CommunityPostType = 'question' | 'discussion'
export type CommunityStatus = 'unresolved' | 'resolved' | 'active' | 'closed'

export const communityLimits = {
  title: [5,80], description: [10,1500], reply: [2,1000], reason: [5,300], courseCode: 24,
  excerpt: 160, feed: 100, postsPerHour: 5, repliesPerTenMinutes: 20, reportsPerDay: 10, courseName: 80,
} as const

export type CommunityDraft = {
  type: CommunityPostType
  title: string
  description: string
  category: CommunityCategory
  courseName: string | null
  courseCode: string | null
}

export type CommunityCommand =
  | { type: 'createPost'; postId: string; post: CommunityDraft }
  | { type: 'editPost'; postId: string; post: Omit<CommunityDraft,'type'> }
  | { type: 'deletePost' | 'closePost' | 'reopenPost'; postId: string }
  | { type: 'addReply'; postId: string; replyId: string; text: string }
  | { type: 'deleteReply' | 'acceptReply'; postId: string; replyId: string }
  | { type: 'setHelpful'; postId: string; replyId: string | null; helpful: boolean }
  | { type: 'reportPost'; postId: string; reason: string }

export type CommunityPostSummary = Omit<CommunityDraft,'description'> & {
  id: string
  excerpt: string
  authorName: string
  authorProgram: string | null
  authorFaculty: string | null
  authorUniversity: string | null
  status: CommunityStatus
  replyCount: number
  helpfulCount: number
  createdAt: string
  lastActivityAt: string
  edited: boolean
  own: boolean
  replied: boolean
}

export type CommunityReply = {
  id: string
  authorName: string
  authorProgram: string | null
  authorFaculty: string | null
  authorUniversity: string | null
  text: string
  createdAt: string
  helpfulCount: number
  viewerHelpful: boolean
  accepted: boolean
  own: boolean
}

export type CommunityThread = CommunityPostSummary & {
  description: string
  viewerHelpful: boolean
  viewerReported: boolean
  replies: CommunityReply[]
}

export type CommunitySnapshot = {
  workspace: CampusSnapshot['workspace']
  posts: CommunityPostSummary[]
  thread: CommunityThread | null
}

export const isOpenPost = (status: CommunityStatus) => status === 'unresolved' || status === 'active'

export function communityStatus(type: CommunityPostType, closed: boolean): CommunityStatus {
  return type === 'question' ? closed ? 'resolved' : 'unresolved' : closed ? 'closed' : 'active'
}

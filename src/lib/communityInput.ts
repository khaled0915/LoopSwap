import { academicCourseCategory, communityCategories, communityLimits, type CommunityCommand, type CommunityDraft, type CommunityPostType } from './communityContract.js'
import { ApiError, id, object, text } from './requestInput.js'

const zeroId = '00000000-0000-0000-0000-000000000000'

function clean(input: unknown, field: string, max: number, min = 1): string {
  if (typeof input !== 'string') throw new ApiError(400, `Enter ${field} (${min}–${max} characters).`)
  if (input.includes('\u0000')) throw new ApiError(400, `Enter ${field} without control characters.`)
  return text(input,field,max,min)
}

function entityId(input: unknown) {
  const value = id(input)
  if (value === zeroId) throw new ApiError(400, 'Invalid community ID.')
  return value
}

function postType(input: unknown): CommunityPostType {
  if (input !== 'question' && input !== 'discussion') throw new ApiError(400, 'Choose a community post type.')
  return input
}

function draftFields(input: unknown, forcedType?: CommunityPostType): CommunityDraft {
  const body = object(input)
  const type = forcedType ?? postType(body.type)
  const category = clean(body.category, 'a category', 48)
  if (!communityCategories.includes(category as typeof communityCategories[number])) throw new ApiError(400, 'Choose a community category.')
  let courseName: string | null
  if (body.courseName === null || body.courseName === undefined) courseName = null
  else if (typeof body.courseName !== 'string') throw new ApiError(400, 'Enter a valid course name.')
  else {
    if (body.courseName.includes('\u0000')) throw new ApiError(400, 'Enter a course name without control characters.')
    courseName = body.courseName.trim()
    if (courseName.length > communityLimits.courseName) throw new ApiError(400, `Enter a course name (0–${communityLimits.courseName} characters).`)
    courseName ||= null
  }
  if (category === academicCourseCategory && !courseName) throw new ApiError(400, 'Enter the course name for an Academic Course post.')
  let courseCode: string | null
  if (body.courseCode === null || body.courseCode === undefined) courseCode = null
  else if (typeof body.courseCode !== 'string') throw new ApiError(400, 'Enter a valid course code.')
  else {
    if (body.courseCode.includes('\u0000')) throw new ApiError(400, 'Enter a course code without control characters.')
    courseCode = body.courseCode.trim()
    if (courseCode.length > communityLimits.courseCode) throw new ApiError(400, `Enter a course code (0–${communityLimits.courseCode} characters).`)
    courseCode ||= null
  }
  return {
    type,
    title: clean(body.title, 'a title', communityLimits.title[1], communityLimits.title[0]),
    description: clean(body.description, 'a description', communityLimits.description[1], communityLimits.description[0]),
    category: category as CommunityDraft['category'],
    courseName,
    courseCode,
  }
}

export function communityDraft(input: unknown): CommunityDraft {
  return draftFields(input)
}

export function communityCommand(input: unknown): CommunityCommand {
  const body = object(input)
  const { type } = body
  if (type === 'createPost') return { type, postId: entityId(body.postId), post: draftFields(body.post) }
  if (type === 'editPost') {
    const post = draftFields(body.post,'question')
    const { type: _type, ...edit } = post
    return { type, postId: entityId(body.postId), post: edit }
  }
  if (type === 'deletePost' || type === 'closePost' || type === 'reopenPost') return { type, postId: entityId(body.postId) }
  if (type === 'addReply') {
    return { type, postId: entityId(body.postId), replyId: entityId(body.replyId),
      text: clean(body.text, 'a reply', communityLimits.reply[1], communityLimits.reply[0]) }
  }
  if (type === 'deleteReply' || type === 'acceptReply') return { type, postId: entityId(body.postId), replyId: entityId(body.replyId) }
  if (type === 'setHelpful') {
    if (typeof body.helpful !== 'boolean') throw new ApiError(400, 'Choose whether this was helpful.')
    return { type, postId: entityId(body.postId), replyId: body.replyId === null ? null : entityId(body.replyId), helpful: body.helpful }
  }
  if (type === 'reportPost') {
    return { type, postId: entityId(body.postId), reason: clean(body.reason, 'a report reason', communityLimits.reason[1], communityLimits.reason[0]) }
  }
  throw new ApiError(400, 'Unknown Community Board action.')
}

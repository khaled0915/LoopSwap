import { projectCategories, projectLimits, type ApplicationDraft, type ProjectCommand, type ProjectDraft } from './projectContract.js'
import { ApiError, id, object, text } from './requestInput.js'

function textRange(input: unknown, field: string, range: readonly [number,number]): string {
  return text(input, field, range[1], range[0])
}

function stringList(input: unknown, field: string, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(input)) throw new ApiError(400,`Choose ${field}.`)
  const values = [...new Set(input.map(item => text(item, field, maxLen).toLowerCase()))]
  if (!values.length || values.length > maxItems) throw new ApiError(400,`Choose 1–${maxItems} ${field}.`)
  return values
}

function post(input: Record<string, unknown>): ProjectDraft {
  const { category, collaboration, maxTeamSize } = input
  if (!projectCategories.includes(category as never)) throw new ApiError(400,'Choose a project category.')
  if (collaboration !== 'on campus' && collaboration !== 'online' && collaboration !== 'either') {
    throw new ApiError(400,'Choose a collaboration preference.')
  }
  const size = Number(maxTeamSize)
  if (!Number.isInteger(size) || size < projectLimits.teamSize[0] || size > projectLimits.teamSize[1]) {
    throw new ApiError(400,`Choose a team size between ${projectLimits.teamSize[0]} and ${projectLimits.teamSize[1]}, including yourself.`)
  }
  return {
    title: textRange(input.title,'a project title',projectLimits.title),
    description: textRange(input.description,'a project description',projectLimits.description),
    category: category as ProjectDraft['category'],
    objectives: textRange(input.objectives,'the project objectives',projectLimits.objectives),
    requiredSkills: stringList(input.requiredSkills,'required skills',projectLimits.skills,projectLimits.skill),
    desiredRoles: stringList(input.desiredRoles,'desired team roles',projectLimits.roles,projectLimits.role),
    maxTeamSize: size,
    duration: textRange(input.duration,'the expected duration',projectLimits.duration),
    availability: textRange(input.availability,'the availability expectation',projectLimits.availabilityText),
    collaboration,
  }
}

function application(input: Record<string, unknown>): ApplicationDraft {
  return {
    skills: stringList(input.skills,'your relevant skills',projectLimits.skills,projectLimits.skill),
    contribution: textRange(input.contribution,'your intended contribution',projectLimits.contribution),
    experience: textRange(input.experience,'your experience',projectLimits.experience),
    availability: textRange(input.availability,'your availability',projectLimits.availabilityText),
    motivation: textRange(input.motivation,'your motivation',projectLimits.motivation),
  }
}

export function projectCommand(input: unknown): ProjectCommand {
  const body = object(input)
  const { type } = body
  if (type === 'createPost') return { type, projectId: id(body.projectId), post: post(object(body.post)) }
  if (type === 'readNotifications') return { type }
  if (type === 'setStatus') {
    if (body.status !== 'open' && body.status !== 'closed' && body.status !== 'completed') {
      throw new ApiError(400,'Choose a project status.')
    }
    return { type, projectId: id(body.projectId), status: body.status }
  }
  if (type === 'apply') return { type, projectId: id(body.projectId), application: application(object(body.application)) }
  if (type === 'withdrawApplication') return { type, projectId: id(body.projectId) }
  if (type === 'acceptApplication' || type === 'rejectApplication') {
    return { type, projectId: id(body.projectId), applicantId: text(body.applicantId,'an applicant',40) }
  }
  if (type === 'removeMember') return { type, projectId: id(body.projectId), memberId: text(body.memberId,'a team member',40) }
  if (type === 'sendMessage') {
    return { type, projectId: id(body.projectId), text: text(body.text,'a message',projectLimits.message) }
  }
  throw new ApiError(400,'Unknown project action.')
}

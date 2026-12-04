import { kinds, makePost, spots, type Command, type Profile } from '../src/lib/skillExchange.js'

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, 'Invalid request.')
  return input as Record<string, unknown>
}

export function id(input: unknown): string {
  if (typeof input !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(input)) {
    throw new ApiError(400, 'Invalid request ID.')
  }
  return input.toLowerCase()
}

export function text(input: unknown, field: string, max: number, min = 1): string {
  const value = typeof input === 'string' ? input.trim() : ''
  if (value.length < min || value.length > max) throw new ApiError(400, `Enter ${field} (${min}–${max} characters).`)
  return value
}

export function exchangeCommand(input: Record<string, unknown>, actor: Profile, showcase: boolean): Command {
  const type = input.type
  if ((type === 'reset' || type === 'simulate') && !showcase) throw new ApiError(403, 'This control is available in the showcase.')
  if (type === 'reset') return { type }
  if (type === 'post') {
    const post = object(input.post)
    const { campusSpot, durationMins, kind } = post
    if (typeof campusSpot !== 'string' || !spots.includes(campusSpot)) throw new ApiError(400, 'Choose a campus spot.')
    if (durationMins !== 20 && durationMins !== 30 && durationMins !== 45) throw new ApiError(400, 'Choose a session duration.')
    if (kind !== kinds[0] && kind !== kinds[1]) throw new ApiError(400, 'Choose a request type.')
    return { type, post: makePost(actor, {
      offerSkill: text(post.offerSkill, 'an offered skill', 48), needSkill: text(post.needSkill, 'a requested skill', 48),
      slot: text(post.slot, 'your available time', 64), courseCode: text(post.courseCode, 'a course code', 24, 0) || undefined,
      campusSpot, durationMins, kind,
    }, id(post.id)) }
  }
  const userId = actor.id
  if (type === 'withdraw') return { type, userId, intentId: id(input.intentId) }
  if (type === 'accept' || type === 'complete' || type === 'cancel' || type === 'simulate') {
    return { type, userId, ringId: id(input.ringId) }
  }
  if (type === 'proposeMeetup') {
    const meetup = object(input.meetup)
    return { type, userId, ringId: id(input.ringId), meetup: {
      startsAt: text(meetup.startsAt, 'a meetup time', 40), place: text(meetup.place, 'a meetup spot', 40),
      link: text(meetup.link, 'a meeting link', 500, 0) || undefined,
    } }
  }
  if (type === 'confirmMeetup') return { type, userId, ringId: id(input.ringId), meetupId: id(input.meetupId) }
  if (type === 'sendMessage') return { type, userId, ringId: id(input.ringId), text: text(input.text, 'a message', 1000) }
  throw new ApiError(400, 'Unknown skill exchange action.')
}

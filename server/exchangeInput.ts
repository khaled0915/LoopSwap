import { kinds, makePost, spots, type Command, type Profile } from '../src/lib/skillExchange.js'
import { ApiError, id, object, text } from '../src/lib/requestInput.js'
export { ApiError, id, object, text } from '../src/lib/requestInput.js'

export function exchangeCommand(input: Record<string, unknown>, actor: Profile, showcase: boolean): Command {
  const type = input.type
  if ((type === 'reset' || type === 'simulate') && !showcase) throw new ApiError(403, 'This control is available in the showcase.')
  if (type === 'reset') {
    const { scenario } = input
    if (scenario !== undefined && scenario !== 'stuck' && scenario !== 'three-way' && scenario !== 'direct') {
      throw new ApiError(400,'Choose a demo scenario.')
    }
    return { type, scenario }
  }
  if (type === 'post') {
    const post = object(input.post)
    const { campusSpot, durationMins, kind } = post
    if (typeof campusSpot !== 'string' || !spots.includes(campusSpot)) throw new ApiError(400, 'Choose a campus spot.')
    if (durationMins !== 20 && durationMins !== 30 && durationMins !== 45) throw new ApiError(400, 'Choose a session duration.')
    if (kind !== kinds[0] && kind !== kinds[1]) throw new ApiError(400, 'Choose a request type.')
    const offers = Array.isArray(post.offerSkills) && post.offerSkills.length > 1
      ? post.offerSkills.slice(0, 5).map(part => text(part, 'an offered skill', 48)).join(',')
      : text(post.offerSkill, 'an offered skill', 120)
    return { type, post: makePost(actor, {
      offerSkill: offers, needSkill: text(post.needSkill, 'a requested skill', 48),
      slot: text(post.slot, 'your available time', 64), courseCode: text(post.courseCode, 'a course code', 24, 0) || undefined,
      campusSpot, durationMins, kind,
      targetIntentId: typeof post.targetIntentId === 'string' && post.targetIntentId ? id(post.targetIntentId) : undefined,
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

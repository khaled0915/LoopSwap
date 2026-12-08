import type { QuickHelpAvailability, QuickHelpCommand } from './quickHelpContract.js'
import { ApiError, id, object, text } from './requestInput.js'

function instant(input: unknown) {
  const value = text(input, 'an availability time', 40)
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/
  const date = new Date(value)
  const calendar = new Date(value.slice(0, 10) + 'T00:00:00Z')
  if (!iso.test(value) || !Number.isFinite(+date) || !Number.isFinite(+calendar) ||
      calendar.toISOString().slice(0, 10) !== value.slice(0, 10)) {
    throw new ApiError(400,'Enter an availability time with a valid date and timezone.')
  }
  return date.toISOString()
}

function feeBdt(input: unknown, label: string): number | null {
  if (input === null || input === undefined || input === '') return null
  const value = Number(input)
  if (!Number.isInteger(value) || value < 1 || value > 100000) throw new ApiError(400,'Enter ' + label + ' between 1 and 100000 BDT.')
  return value
}

function helperMode(input: unknown): 'volunteer' | 'paid' | 'both' {
  if (input === 'volunteer' || input === 'paid' || input === 'both') return input
  throw new ApiError(400,'Choose a helper compensation mode.')
}

function availability(input: Record<string, unknown>): QuickHelpAvailability {
  const { meetingMode } = input
  if (meetingMode !== 'online' && meetingMode !== 'campus') throw new ApiError(400,'Choose a meeting mode.')
  const availableFrom = instant(input.availableFrom)
  const availableUntil = instant(input.availableUntil)
  if (Date.parse(availableUntil) <= Date.parse(availableFrom)) throw new ApiError(400,'Choose a valid availability window.')
  const mode = input.helpMode === undefined ? 'volunteer' : helperMode(input.helpMode)
  const rate = feeBdt(input.defaultRateBdt, 'a default rate')
  if (mode === 'volunteer' && rate !== null) throw new ApiError(400,'Volunteer help cannot have a default rate.')
  return {
    topic: text(input.topic,'a topic',48).toLowerCase(),
    courseCode: text(input.courseCode,'a course code',24,0).toUpperCase() || null,
    meetingMode, availableFrom, availableUntil,
    description: text(input.description,'an expertise description',280,0) || undefined,
    paused: input.paused === true,
    helpMode: mode, defaultRateBdt: rate,
  }
}

function compensation(input: unknown): 'free' | 'paid' | 'either' {
  if (input === 'free' || input === 'paid' || input === 'either') return input
  throw new ApiError(400,'Choose a help preference.')
}

export function quickHelpCommand(input: unknown): QuickHelpCommand {
  const body = object(input)
  const { type } = body
  if (type === 'createRequest') {
    const request = object(body.request)
    const { urgency, durationMins } = request
    if (urgency !== 'normal' && urgency !== 'urgent') throw new ApiError(400,'Choose an urgency.')
    if (durationMins !== 10 && durationMins !== 15 && durationMins !== 20) throw new ApiError(400,'Choose a help duration.')
    const window = availability(request)
    if (Date.parse(window.availableUntil) - Date.parse(window.availableFrom) < durationMins * 60_000) {
      throw new ApiError(400,'The availability window must fit the help duration.')
    }
    const pref = request.compensation === undefined ? 'free' : compensation(request.compensation)
    const budget = feeBdt(request.maxBudgetBdt, 'a maximum budget')
    if (pref === 'free' && budget !== null) throw new ApiError(400,'Free help does not need a maximum budget.')
    return { type, helpRequestId: id(body.helpRequestId), request: {
      ...window, urgency, durationMins, compensation: pref, maxBudgetBdt: budget,
      title: text(request.title,'a title',80),
      description: text(request.description,'a description',1500),
    } }
  }
  if (type === 'setAvailability') return { type, availability: availability(object(body.availability)) }
  if (type === 'readNotifications') return { type }
  if (type === 'offerHelp') {
    return { type, helpRequestId: id(body.helpRequestId), proposedFeeBdt: feeBdt(body.proposedFeeBdt, 'a proposed fee') }
  }
  if (type === 'acceptOffer' || type === 'rejectOffer') {
    return { type, helpRequestId: id(body.helpRequestId), studentId: text(body.studentId,'a student',40) }
  }
  if (type === 'cancelRequest' || type === 'declineInvitation') return { type, helpRequestId: id(body.helpRequestId) }
  if (type === 'inviteHelpers') {
    const { helperIds, responseMins = 30 } = body
    if (!Array.isArray(helperIds) || !helperIds.length || helperIds.length > 5) throw new ApiError(400,'Choose one to five helpers.')
    const picked = helperIds.map(helper => text(helper,'a helper',40))
    if (new Set(picked).size !== picked.length) throw new ApiError(400,'Choose each helper once.')
    if (responseMins !== 15 && responseMins !== 30 && responseMins !== 60) throw new ApiError(400,'Choose a response time.')
    return { type, helpRequestId: id(body.helpRequestId), helperIds: picked, responseMins }
  }
  if (type === 'claimRequest') {
    return { type, helpRequestId: id(body.helpRequestId), proposedFeeBdt: feeBdt(body.proposedFeeBdt, 'a proposed fee') }
  }
  if (type === 'proposeFeeRevision') {
    const fee = feeBdt(body.feeBdt, 'a revised fee')
    if (fee === null) throw new ApiError(400,'Enter a revised fee.')
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId), feeBdt: fee }
  }
  if (type === 'confirmFeeRevision' || type === 'declineFeeRevision') {
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId) }
  }
  if (type === 'acceptClaim' || type === 'declineClaim') {
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId) }
  }
  if (type === 'proposeMeetup') {
    const meetup = object(body.meetup)
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId), meetup: {
      startsAt: instant(meetup.startsAt), place: text(meetup.place,'a meetup spot',40),
      link: text(meetup.link,'a meeting link',500,0) || undefined,
    } }
  }
  if (type === 'confirmMeetup') {
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId), meetupId: id(body.meetupId) }
  }
  if (type === 'sendMessage') {
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId), text: text(body.text,'a message',1000) }
  }
  if (type === 'relayHelp') {
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId), note: text(body.note,'a handoff note',600) }
  }
  if (type === 'startSession' || type === 'markHelpProvided' || type === 'confirmResolved' || type === 'requestMoreHelp') {
    return { type, helpRequestId: id(body.helpRequestId), claimId: id(body.claimId) }
  }
  throw new ApiError(400,'Unknown Quick Help action.')
}

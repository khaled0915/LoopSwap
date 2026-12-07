import { availableIntents, findSwapRings, type SwapIntent } from './cycleEngine.js'

export const personas = ['Khaled', 'Rafi', 'Nusrat', 'Tanvir'] as const
// Titles from the AIUB BSc CSE curriculum and undergraduate catalog:
// https://www.aiub.edu/faculties/fst/programs/under-graduate/bachelor-of-science-in-computer-science--engineering
// https://www.aiub.edu/faculties/fst/ug-course-catalog
// OOP 1 is the campus name for CSC 1205 Object Oriented Programming 1.
export const exampleCourses = ['OOP 1', 'Introduction to Database', 'Data Structure', 'Algorithms', 'Operating System', 'Web Technologies']
export const suggestedSkills = ['Python', 'C++', 'SQL', 'Java']
const demoSkills = ['Docker', 'Figma', 'React', 'Assembly', 'LaTeX']
export const skills = [...exampleCourses, ...suggestedSkills, ...demoSkills]
export const spots = ['Annex 3', 'Library 4F', 'D-Building', 'Online']
export const kinds = ['Micro-Help', 'Project Partner'] as const

export function swapKindLabel(kind: typeof kinds[number]) {
  return kind === 'Micro-Help' ? 'Short swap' : kind
}
export type Intent = SwapIntent & { campusSpot: string; kind: typeof kinds[number];
  userProgram?: string | null; userFaculty?: string | null }
export type Profile = { id: string; name: string }
export type Member = { intentId: string; accepted: boolean; completed: boolean }
export type MeetupDraft = { startsAt: string; place: string; link?: string }
export type Meetup = MeetupDraft & { id: string; confirmedUserIds: string[] }
export type ChatMessage = { id: string; userId: string; text: string; sentAt: string }
export type Ring = { id: string; status: 'proposed' | 'locked' | 'completed' | 'cancelled'; members: Member[];
  meetup?: Meetup; messages?: ChatMessage[] }
export type ExchangeState = {
  profiles: Profile[]; intents: Intent[]; rings: Ring[];
  busyUserIds?: string[]; counts?: { direct: number; active: number }
}
export type Draft = Pick<Intent, 'offerSkill' | 'needSkill' | 'courseCode' | 'durationMins' | 'slot' | 'campusSpot' | 'kind'>
export type DemoScenario = 'stuck' | 'three-way' | 'direct'
export type Command = { type: 'post'; post: Intent } | { type: 'reset'; scenario?: DemoScenario } |
  { type: 'withdraw'; intentId: string; userId: string } |
  { type: 'accept' | 'complete' | 'simulate' | 'cancel'; ringId: string; userId: string } |
  { type: 'proposeMeetup'; ringId: string; userId: string; meetup: MeetupDraft } |
  { type: 'confirmMeetup'; ringId: string; userId: string; meetupId: string } |
  { type: 'sendMessage'; ringId: string; userId: string; text: string }

export function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
export const defaultDraft: Draft = { offerSkill: '', needSkill: '', courseCode: '', durationMins: 30,
  slot: 'Online Evening', campusSpot: 'Online', kind: 'Micro-Help' }

export function makePost(profile: Profile, draft: Draft, id: string): Intent {
  return { ...draft, id, userId: profile.id, userName: profile.name, status: 'open',
    offerSkill: draft.offerSkill.trim().toLowerCase(), needSkill: draft.needSkill.trim().toLowerCase() }
}
export function skillLabel(tag: string) {
  return skills.find(s => s.toLowerCase() === tag.toLowerCase()) ?? tag
}
export function seed(profiles = personas.map(name => ({ id: uuid(), name: String(name) })),
  scenario: DemoScenario = 'stuck'): ExchangeState {
  const [khaled, rafi, nusrat, tanvir] = personas.map(name => profiles.find(p => p.name === name)!)
  const batch = uuid().slice(0,-1)
  const intents = [
    makePost(rafi, { ...defaultDraft, offerSkill: 'Figma', needSkill: 'Algorithms', campusSpot: 'Library 4F' }, batch + '1'),
    makePost(nusrat, { ...defaultDraft, offerSkill: 'Algorithms', needSkill: 'Docker' }, batch + '2'),
    makePost(tanvir, { ...defaultDraft, offerSkill: 'SQL', needSkill: 'Python', kind: 'Project Partner' }, batch + '3'),
    makePost(tanvir, { ...defaultDraft, offerSkill: 'Assembly', needSkill: 'LaTeX', campusSpot: 'Annex 3' }, batch + '4'),
  ]
  const exchange: ExchangeState = { profiles, intents, rings: [] }
  if (scenario === 'stuck') return exchange
  const draft = scenario === 'direct'
    ? { ...defaultDraft, offerSkill: 'Python', needSkill: 'SQL' }
    : { ...defaultDraft, offerSkill: 'Docker', needSkill: 'Figma' }
  return reserveMatches(exchange,[...intents,makePost(khaled,draft,batch + '0')])
}

export class ExchangeRuleError extends Error {}

function reserveMatches(exchange: ExchangeState, intents: Intent[]): ExchangeState {
  const matches = findSwapRings(availableIntents(intents)).rings
  const rings: Ring[] = matches.map(match => ({ id: uuid(), status: 'proposed',
    members: match.edges.map(({ helper }) => ({ intentId: helper.id, accepted: false, completed: false })) }))
  const matched = new Set(rings.flatMap(r => r.members.map(m => m.intentId)))
  return { ...exchange, intents: intents.map(i => matched.has(i.id) ? { ...i, status: 'in_ring' } : i), rings: [...exchange.rings, ...rings] }
}

export function updateMeetup(input: MeetupDraft, userId: string, now = Date.now()): Meetup {
  const start = new Date(input.startsAt)
  if (!Number.isFinite(start.getTime()) || start.getTime() <= now) throw new ExchangeRuleError('Choose a future meetup time.')
  if (!spots.includes(input.place)) throw new ExchangeRuleError('Choose a campus spot or Online.')
  const link = input.link?.trim()
  if (input.place === 'Online') {
    let parsed: URL | undefined
    try { if (link) parsed = new URL(link) } catch { /* The validation below handles malformed links. */ }
    if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password || (link?.length ?? 0) > 500) {
      throw new ExchangeRuleError('Enter a valid HTTPS meeting link.')
    }
  }
  return { id: uuid(), startsAt: start.toISOString(), place: input.place, link: input.place === 'Online' ? link : undefined,
    confirmedUserIds: [userId] }
}

export function transition(exchange: ExchangeState, command: Command): ExchangeState {
  if (command.type === 'reset') return seed(exchange.profiles,command.scenario)
  if (command.type === 'post') {
    const post = command.post
    if (exchange.intents.some(i => i.id === post.id)) return exchange
    if (!post.offerSkill || !post.needSkill || post.offerSkill === post.needSkill) throw new ExchangeRuleError('Choose two different skills.')
    return reserveMatches(exchange, [...exchange.intents, post])
  }
  if (command.type === 'withdraw') {
    const intent = exchange.intents.find(i => i.id === command.intentId)
    if (!intent || intent.userId !== command.userId || intent.status !== 'open') throw new ExchangeRuleError('This request cannot be withdrawn.')
    return { ...exchange, intents: exchange.intents.map(i => i === intent ? { ...i, status: 'withdrawn' } : i) }
  }
  const ring = exchange.rings.find(r => r.id === command.ringId)
  if (!ring) throw new ExchangeRuleError('This ring is no longer available.')
  const mine = ring.members.find(m => exchange.intents.find(i => i.id === m.intentId)?.userId === command.userId)
  if (!mine && command.type !== 'simulate') throw new ExchangeRuleError('This action is available to ring members.')
  const replace = (next: Ring, intents = exchange.intents): ExchangeState =>
    ({ ...exchange, intents, rings: exchange.rings.map(r => r === ring ? next : r) })
  if (ring.status === 'completed' || ring.status === 'cancelled') throw new ExchangeRuleError('This ring is closed.')
  if (command.type === 'cancel') {
    const intents = exchange.intents.map(i => ring.members.some(m => m.intentId === i.id)
      ? { ...i, status: i.id === mine?.intentId ? 'withdrawn' as const : 'open' as const } : i)
    const cancelled = replace({ ...ring, status: 'cancelled' }, intents)
    return reserveMatches(cancelled, intents)
  }
  if (command.type === 'proposeMeetup' || command.type === 'confirmMeetup' || command.type === 'sendMessage') {
    if (ring.status !== 'locked') throw new ExchangeRuleError('Everyone must accept before coordinating.')
    if (command.type === 'proposeMeetup') {
      return replace({ ...ring, meetup: updateMeetup(command.meetup, command.userId) })
    }
    if (command.type === 'confirmMeetup') {
      const meetup = ring.meetup
      if (!meetup || meetup.id !== command.meetupId) throw new ExchangeRuleError('The meetup changed. Check the latest proposal.')
      if (Date.parse(meetup.startsAt) <= Date.now()) throw new ExchangeRuleError('Propose a new meetup time.')
      if (meetup.confirmedUserIds.includes(command.userId)) return exchange
      return replace({ ...ring, meetup: { ...meetup, confirmedUserIds: [...meetup.confirmedUserIds, command.userId] } })
    }
    const text = command.text.trim()
    if (!text || text.length > 1000) throw new ExchangeRuleError('Enter a message of up to 1,000 characters.')
    return replace({ ...ring, messages: [...(ring.messages ?? []), { id: uuid(), userId: command.userId, text, sentAt: new Date().toISOString() }] })
  }
  if (command.type === 'complete' && ring.status !== 'locked') throw new ExchangeRuleError('Everyone must accept first.')
  if (command.type === 'simulate' && (ring.members.length !== 3 || ring.status !== 'proposed')) throw new ExchangeRuleError('Select a proposed three-way ring.')
  if (command.type === 'accept' && mine?.accepted) return exchange
  const members = ring.members.map(m => {
    if (command.type === 'simulate') return { ...m, accepted: true }
    if (m !== mine) return m
    return command.type === 'accept' ? { ...m, accepted: true } : { ...m, completed: true }
  })
  const status = members.every(m => m.completed) ? 'completed' : members.every(m => m.accepted) ? 'locked' : 'proposed'
  const intents = exchange.intents.map(i => status === 'completed' && members.some(m => m.intentId === i.id)
    ? { ...i, status: 'completed' as const } : i)
  return replace({ ...ring, members, status }, intents)
}

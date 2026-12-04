import { availableIntents, findSwapRings, type SwapIntent } from './cycleEngine'

export const personas = ['Khaled', 'Rafi', 'Nusrat', 'Tanvir'] as const
export const skills = ['Docker', 'Figma', 'Algorithms', 'React', 'SQL', 'Assembly', 'LaTeX']
export const spots = ['Annex 3', 'Library 4F', 'D-Building', 'Online']
export const kinds = ['Micro-Help', 'Project Partner'] as const
export type Intent = SwapIntent & { campusSpot: string; kind: typeof kinds[number] }
export type Profile = { id: string; name: string }
export type Member = { intentId: string; accepted: boolean; completed: boolean }
export type Ring = { id: string; status: 'proposed' | 'locked' | 'completed'; members: Member[] }
export type Market = { profiles: Profile[]; intents: Intent[]; rings: Ring[] }
export type Draft = Pick<Intent, 'offerSkill' | 'needSkill' | 'courseCode' | 'durationMins' | 'slot' | 'campusSpot' | 'kind'>
export type Command = { type: 'post'; post: Intent } | { type: 'reset' } |
  { type: 'accept' | 'complete' | 'simulate'; ringId: string; userId: string }

export function uuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
export const defaultDraft: Draft = { offerSkill: 'Docker', needSkill: 'Figma', courseCode: '', durationMins: 30,
  slot: 'Online Evening', campusSpot: 'Online', kind: 'Micro-Help' }

export function makePost(profile: Profile, draft: Draft, id: string): Intent {
  return { ...draft, id, userId: profile.id, userName: profile.name, status: 'open',
    offerSkill: draft.offerSkill.trim().toLowerCase(), needSkill: draft.needSkill.trim().toLowerCase() }
}
export function skillLabel(tag: string) {
  return skills.find(s => s.toLowerCase() === tag.toLowerCase()) ?? tag
}
export function seed(profiles = personas.map(name => ({ id: uuid(), name: String(name) }))) : Market {
  const [, rafi, nusrat, tanvir] = personas.map(name => profiles.find(p => p.name === name)!)
  const intents = [
    makePost(rafi, { ...defaultDraft, offerSkill: 'Figma', needSkill: 'Algorithms', campusSpot: 'Library 4F' }, uuid()),
    makePost(nusrat, { ...defaultDraft, offerSkill: 'Algorithms', needSkill: 'Docker' }, uuid()),
    makePost(tanvir, { ...defaultDraft, offerSkill: 'SQL', needSkill: 'Python', kind: 'Project Partner' }, uuid()),
    makePost(tanvir, { ...defaultDraft, offerSkill: 'Assembly', needSkill: 'LaTeX', campusSpot: 'Annex 3' }, uuid()),
  ]
  return { profiles, intents, rings: [] }
}

export function transition(market: Market, command: Command): Market {
  if (command.type === 'reset') return seed(market.profiles)
  if (command.type === 'post') {
    const post = command.post
    if (market.intents.some(i => i.id === post.id)) return market
    if (!post.offerSkill || !post.needSkill || post.offerSkill === post.needSkill) throw Error('Choose two different skills.')
    const intents = [...market.intents, post]
    const matches = findSwapRings(availableIntents(intents)).rings
    const rings: Ring[] = matches.map(match => ({ id: uuid(), status: 'proposed',
      members: match.edges.map(({ helper }) => ({ intentId: helper.id, accepted: false, completed: false })) }))
    const matched = new Set(rings.flatMap(r => r.members.map(m => m.intentId)))
    return { ...market, intents: intents.map(i => matched.has(i.id) ? { ...i, status: 'in_ring' } : i), rings: [...market.rings, ...rings] }
  }
  const ring = market.rings.find(r => r.id === command.ringId)
  if (!ring) throw Error('This ring is no longer available.')
  const mine = ring.members.find(m => market.intents.find(i => i.id === m.intentId)?.userId === command.userId)
  if (!mine && command.type !== 'simulate') throw Error('Select a member of this ring.')
  if (command.type === 'complete' && ring.status === 'proposed') throw Error('Everyone must accept first.')
  if (command.type === 'simulate' && ring.members.length !== 3) throw Error('Select a three-way ring.')
  const members = ring.members.map(m => {
    if (command.type === 'simulate') return { ...m, accepted: true }
    if (m !== mine) return m
    return command.type === 'accept' ? { ...m, accepted: true } : { ...m, completed: true }
  })
  const status = members.every(m => m.completed) ? 'completed' : members.every(m => m.accepted) ? 'locked' : 'proposed'
  const intents = market.intents.map(i => status === 'completed' && members.some(m => m.intentId === i.id)
    ? { ...i, status: 'completed' as const } : i)
  return { ...market, intents, rings: market.rings.map(r => r.id === ring.id ? { ...r, members, status } : r) }
}

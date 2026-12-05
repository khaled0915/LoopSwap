import { previewRing } from './cycleEngine'
import { defaultDraft, makePost, skillLabel, type Draft, type ExchangeState, type Profile } from './skillExchange'

export function swapOpportunities(exchange: ExchangeState, profile: Profile, offer: string, id: string) {
  return exchange.intents.filter(intent => intent.status === 'open' && intent.userId !== profile.id).map(intent => {
    const draft = { ...defaultDraft, offerSkill: offer, needSkill: skillLabel(intent.offerSkill),
      kind: intent.kind, slot: intent.slot, campusSpot: intent.campusSpot, durationMins: intent.durationMins }
    const post = makePost(profile,draft,id)
    const match = post.offerSkill && post.offerSkill !== post.needSkill
      ? previewRing(exchange.intents,post,exchange.busyUserIds) : undefined
    return { intent, draft, size: match?.intentIds.includes(intent.id) ? match.intentIds.length : 0 }
  })
}

export function recommendedSwaps(exchange: ExchangeState, profile: Profile, id: string,
  draft: Draft | null, teach: string[], learn: string[]) {
  const availableOffers = new Set(exchange.intents.filter(intent => intent.userId !== profile.id && intent.status === 'open')
    .map(intent => intent.offerSkill))
  const preferences = [...(draft ? [draft] : []),...teach.flatMap(offerSkill => learn
    .filter(needSkill => availableOffers.has(needSkill.trim().toLowerCase()))
    .map(needSkill => ({ ...defaultDraft, slot: '', offerSkill, needSkill })))]
  const matches = new Map<string,{ id: string; name: string; skill: string; size: number; offer: string }>()
  for (const preference of preferences) {
    const normalized = makePost(profile,preference,id)
    if (!normalized.offerSkill || !normalized.needSkill || normalized.offerSkill === normalized.needSkill) continue
    const ring = previewRing(exchange.intents,normalized,exchange.busyUserIds)
    if (!ring) continue
    const provider = ring.edges.find(edge => edge.receiver.id === id)?.helper
    if (provider && !matches.has(provider.id)) {
      matches.set(provider.id,{ id: provider.id, name: provider.userName, skill: skillLabel(provider.offerSkill),
        size: ring.intentIds.length, offer: preference.offerSkill })
    }
    if (matches.size === 3) break
  }
  return [...matches.values()]
}

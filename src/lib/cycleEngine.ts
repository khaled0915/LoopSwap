export interface SwapIntent {
  id: string
  userId: string
  userName: string
  offerSkill: string
  needSkill: string
  courseCode?: string
  slot: string
  durationMins: 20 | 30 | 45
  status: 'open' | 'in_ring' | 'completed' | 'withdrawn'
}

export interface SwapRing {
  /** Canonical graph order: each intent needs the next intent's offer. */
  intentIds: string[]
  /** Delivery order: each helper teaches the next receiver. */
  edges: { helper: SwapIntent; receiver: SwapIntent; skill: string }[]
}

export interface MatchReport {
  rings: SwapRing[]
  directMatchCount: number
  loopSwapMatchCount: number
  unmatchedIntents: SwapIntent[]
  adjacencyDebug: Record<string, string[]>
  canonicalCycles: string[][]
}

function buildGraph(intents: SwapIntent[]) {
  const offers = new Map<string, SwapIntent[]>()
  for (const intent of intents) {
    const group = offers.get(intent.offerSkill)
    if (group) group.push(intent)
    else offers.set(intent.offerSkill, [intent])
  }
  return new Map(intents.map(intent => [
    intent.id,
    (offers.get(intent.needSkill) ?? []).filter(helper => helper.userId !== intent.userId),
  ]))
}

function sharedSlotScore(members: SwapIntent[]): number {
  let score = 0
  for (let i = 0; i < members.length; i++) {
    for (let j = i + 1; j < members.length; j++) {
      if (members[i].slot === members[j].slot) score += 2
    }
  }
  return score
}

function findCycles(graph: Map<string, SwapIntent[]>, starts: SwapIntent[]) {
  const cycles: { members: SwapIntent[]; slotScore: number }[] = []
  function visit(path: SwapIntent[]) {
    const first = path[0]
    const last = path[path.length - 1]
    for (const next of graph.get(last.id) ?? []) {
      if (next.id === first.id && path.length >= 2) {
        cycles.push({ members: path, slotScore: sharedSlotScore(path) })
        continue
      }
      // Only the smallest ID may start a cycle, so rotations are never emitted.
      if (path.length === 4 || next.id <= first.id) continue
      if (path.some(member => member.userId === next.userId)) continue
      visit([...path, next])
    }
  }
  for (const start of starts) visit([start])
  return cycles
}

function toRing(members: SwapIntent[]): SwapRing {
  // Reverse the need-to-offer traversal for delivery, keeping the canonical start.
  const helpers = [members[0], ...members.slice(1).reverse()]
  return {
    intentIds: members.map(member => member.id),
    edges: helpers.map((helper, index) => ({
      helper,
      receiver: helpers[(index + 1) % helpers.length],
      skill: helper.offerSkill,
    })),
  }
}

export function findSwapRings(intents: readonly SwapIntent[]): MatchReport {
  const open = intents.filter(intent => intent.status === 'open')
  const sorted = [...open].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const graph = buildGraph(sorted)
  const cycles = findCycles(graph, sorted)
  // Stable sorting retains canonical traversal order for equally scored cycles.
  cycles.sort((a, b) => a.members.length - b.members.length || b.slotScore - a.slotScore)

  const rings: SwapRing[] = []
  const bookedUsers = new Set<string>()
  const matchedIntents = new Set<string>()
  let directMatchCount = 0
  for (const { members } of cycles) {
    if (members.some(member => bookedUsers.has(member.userId))) continue
    rings.push(toRing(members))
    for (const member of members) {
      bookedUsers.add(member.userId)
      matchedIntents.add(member.id)
    }
    // All direct swaps are considered before longer rings, giving the pair-only baseline.
    if (members.length === 2) directMatchCount += 2
  }
  return {
    rings,
    directMatchCount,
    loopSwapMatchCount: bookedUsers.size,
    unmatchedIntents: open.filter(intent => !matchedIntents.has(intent.id)),
    adjacencyDebug: Object.fromEntries(Array.from(graph, ([id, helpers]) => [id, helpers.map(helper => helper.id)])),
    canonicalCycles: cycles.map(({ members }) => members.map(member => member.id)),
  }
}

/** Members in an unfinished ring cannot take another seat through a second post. */
export function availableIntents(intents: readonly SwapIntent[], busyUserIds: readonly string[] = []) {
  const booked = new Set([...busyUserIds, ...intents.filter(i => i.status === 'in_ring').map(i => i.userId)])
  return intents.filter(i => i.status === 'open' && !booked.has(i.userId))
}

export function previewRing(intents: readonly SwapIntent[], post: SwapIntent, busyUserIds?: readonly string[]) {
  return findSwapRings(availableIntents([...intents, post], busyUserIds)).rings.find(r => r.intentIds.includes(post.id))
}

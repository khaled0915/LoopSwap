import { describe, expect, it } from 'vitest'
import { findSwapRings, type SwapIntent } from './cycleEngine'

function intent(id: string, offerSkill: string, needSkill: string, overrides: Partial<SwapIntent> = {}): SwapIntent {
  return { id, userId: id, userName: id, offerSkill, needSkill, slot: 'Evening', durationMins: 30, status: 'open', ...overrides }
}

const trio = [
  intent('a', 'docker', 'figma'),
  intent('b', 'figma', 'algorithms'),
  intent('c', 'algorithms', 'docker'),
]

describe('findSwapRings', () => {
  it('unlocks three students with no direct matches and labels help in delivery order', () => {
    const report = findSwapRings(trio)
    expect(report.directMatchCount).toBe(0)
    expect(report.loopSwapMatchCount).toBe(3)
    expect(report.unmatchedIntents).toEqual([])
    expect(report.adjacencyDebug).toEqual({ a: ['b'], b: ['c'], c: ['a'] })
    expect(report.rings).toHaveLength(1)
    expect(report.rings[0].edges.map(e => [e.helper.userId, e.receiver.userId, e.skill])).toEqual([
      ['a', 'c', 'docker'], ['c', 'b', 'algorithms'], ['b', 'a', 'figma'],
    ])
  })

  it('selects a competing direct swap even when the trio has better slot overlap', () => {
    const partner = intent('d', 'figma', 'docker', { slot: 'Morning' })
    const report = findSwapRings([...trio, partner])
    expect(report.rings.map(r => r.intentIds)).toEqual([['a', 'd']])
    expect(report.directMatchCount).toBe(2)
    expect(report.loopSwapMatchCount).toBe(2)
    expect(report.unmatchedIntents).toEqual([trio[1], trio[2]])
  })

  it.each([4, 5])('applies the four-person cap to an isolated cycle of length %i', length => {
    const posts = Array.from({ length }, (_, i) => intent(String(i), 'skill' + i, 'skill' + ((i + 1) % length)))
    const report = findSwapRings(posts)
    expect(report.rings.map(r => r.intentIds)).toEqual(length === 4 ? [['0', '1', '2', '3']] : [])
    expect(report.canonicalCycles).toEqual(length === 4 ? [['0', '1', '2', '3']] : [])
    expect(report.unmatchedIntents).toEqual(length === 4 ? [] : posts)
  })

  it('deduplicates rotations before selection and preserves directed order across input permutations', () => {
    const posts = [intent('a', 'x', 'y'), intent('c', 'y', 'z'), intent('b', 'z', 'x')]
    for (const order of [posts, [posts[1], posts[2], posts[0]], [...posts].reverse()]) {
      const report = findSwapRings(order)
      expect(report.canonicalCycles).toEqual([['a', 'c', 'b']])
      expect(report.rings.map(r => r.intentIds)).toEqual(report.canonicalCycles)
    }
  })

  it('excludes self-loops and edges between different intents owned by the same user', () => {
    const posts = [intent('a', 'sql', 'sql'), intent('b', 'sql', 'sql', { userId: 'a' })]
    const report = findSwapRings(posts)
    expect(report.adjacencyDebug).toEqual({ a: [], b: [] })
    expect(report.canonicalCycles).toEqual([])
    expect(report.loopSwapMatchCount).toBe(0)
  })

  it('books a user only once across separate intents while selecting independent rings', () => {
    const posts = [
      intent('a', 'x', 'y'), intent('b', 'y', 'x'),
      intent('c', 'p', 'q', { userId: 'a' }), intent('d', 'q', 'p'),
      intent('e', 'm', 'n'), intent('f', 'n', 'm'),
    ]
    const report = findSwapRings(posts)
    expect(report.canonicalCycles).toHaveLength(3)
    expect(report.rings).toHaveLength(2)
    const users = report.rings.flatMap(r => r.edges.map(e => e.helper.userId))
    expect(new Set(users).size).toBe(users.length)
    expect(report.directMatchCount).toBe(4)
    expect(report.loopSwapMatchCount).toBe(4)
    expect(report.unmatchedIntents).toHaveLength(2)
  })

  it('rejects a ring containing two nonadjacent intents from the same student', () => {
    const report = findSwapRings([
      intent('a', 'x', 'y'), intent('b', 'y', 'z'),
      intent('c', 'z', 'w', { userId: 'a' }), intent('d', 'w', 'x'),
    ])
    expect(report.canonicalCycles).toEqual([])
    expect(report.loopSwapMatchCount).toBe(0)
  })

  it('uses shared slots to choose between equal-length swaps', () => {
    const report = findSwapRings([
      intent('a', 'x', 'y'), intent('b', 'y', 'x', { slot: 'Morning' }), intent('c', 'y', 'x'),
    ])
    expect(report.rings.map(r => r.intentIds)).toEqual([['a', 'c']])
  })

  it('only includes open intents in the graph and the unmatched list', () => {
    const report = findSwapRings([trio[0], { ...trio[1], status: 'completed' }, { ...trio[2], status: 'in_ring' }])
    expect(report.adjacencyDebug).toEqual({ a: [] })
    expect(report.rings).toEqual([])
    expect(report.unmatchedIntents).toEqual([trio[0]])
  })
})

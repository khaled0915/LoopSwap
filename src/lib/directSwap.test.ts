import { describe, expect, it } from 'vitest'
import { defaultDraft, makePost, seed, transition, uuid } from './skillExchange'

function directPost(state: ReturnType<typeof seed>) {
  const rafi = state.profiles.find(p => p.name === 'Rafi')!
  const target = state.intents.find(i => i.userId === rafi.id)!
  const khaled = state.profiles.find(p => p.name === 'Khaled')!
  return {
    target,
    post: makePost(khaled, { ...defaultDraft, offerSkill: target.needSkill, needSkill: target.offerSkill,
      targetIntentId: target.id }, uuid()),
    khaled,
  }
}

describe('direct swap requests', () => {
  it('forms a proposed 1-1 ring immediately with the sender pre-accepted', () => {
    const state = seed()
    const { post, target } = directPost(state)
    const next = transition(state, { type: 'post', post })
    expect(next.rings).toHaveLength(1)
    const ring = next.rings[0]
    expect(ring.status).toBe('proposed')
    expect(ring.members).toHaveLength(2)
    expect(ring.members.find(m => m.intentId === post.id)?.accepted).toBe(true)
    expect(ring.members.find(m => m.intentId === target.id)?.accepted).toBe(false)
    for (const id of [post.id, target.id]) {
      expect(next.intents.find(i => i.id === id)?.status).toBe('in_ring')
    }
  })

  it('locks when the recipient accepts, with no further action from the sender', () => {
    const state = seed()
    const { post, target } = directPost(state)
    const recipient = state.profiles.find(p => p.id === target.userId)!
    const proposed = transition(state, { type: 'post', post })
    const locked = transition(proposed, { type: 'accept', ringId: proposed.rings[0].id, userId: recipient.id })
    expect(locked.rings[0].status).toBe('locked')
  })

  it('reopens the sender intent as an open swap when the recipient declines', () => {
    const state = seed()
    const { post, target } = directPost(state)
    const recipient = state.profiles.find(p => p.id === target.userId)!
    const proposed = transition(state, { type: 'post', post })
    const declined = transition(proposed, { type: 'cancel', ringId: proposed.rings[0].id, userId: recipient.id })
    expect(declined.rings[0].status).toBe('cancelled')
    expect(declined.intents.find(i => i.id === post.id)?.status).toBe('open')
    expect(declined.intents.find(i => i.id === target.id)?.status).toBe('withdrawn')
  })

  it('rejects answers that do not mirror the target skills exactly', () => {
    const state = seed()
    const { post } = directPost(state)
    const wrong = { ...post, id: uuid(), offerSkill: 'python' }
    expect(() => transition(state, { type: 'post', post: wrong })).toThrow(/mirror/)
  })

  it('rejects direct answers to your own post and to posts in active rings', () => {
    const state = seed()
    const { post, target } = directPost(state)
    const own = { ...post, id: uuid(), userId: target.userId }
    expect(() => transition(state, { type: 'post', post: own })).toThrow(/your own/)
    const taken = transition(state, { type: 'post', post })
    const late = { ...post, id: uuid(), userId: state.profiles.find(p => p.name === 'Tanvir')!.id }
    expect(() => transition(taken, { type: 'post', post: late })).toThrow(/no longer open/)
  })

  it('ignores replayed posts idempotently', () => {
    const state = seed()
    const { post } = directPost(state)
    const once = transition(state, { type: 'post', post })
    const twice = transition(once, { type: 'post', post })
    expect(twice.rings).toHaveLength(1)
  })
})

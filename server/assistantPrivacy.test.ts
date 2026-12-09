import { afterEach, describe, expect, it, vi } from 'vitest'
import { polishWithGemini } from './assistantStore.js'
import type { CopilotDigest, CopilotReply } from '../src/lib/assistantBrain.js'

const digest = {
  student: { skills: ['react'] },
  exchangePosts: [{ id: 'p1', name: 'Nusrat Jahan', teaches: ['writing'], learns: ['react'], overlap: 1 }],
} as unknown as CopilotDigest
const reply: CopilotReply = { body: 'Here is what I found on campus:\n- **Nusrat Jahan** teaches writing in Skill Exchange', refs: [] }

function provider(text: string) {
  return vi.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ text }) } }] }) })
}

describe('copilot polish privacy', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('never sends a display name to the provider and restores it in the answer', async () => {
    const fetchMock = provider('I found one match for you on campus: **[[S1]]** teaches writing in Skill Exchange.')
    vi.stubGlobal('fetch', fetchMock)
    const polished = await polishWithGemini({ kimi: 'k' }, 'who teaches writing', reply, digest)
    const sent = (fetchMock.mock.calls[0][1] as { body: string }).body
    expect(sent).not.toContain('Nusrat')
    expect(sent).toContain('[[S1]]')
    expect(polished).toContain('**Nusrat Jahan** teaches writing')
    expect(polished).not.toContain('[[S1]]')
  })

  it('keeps the deterministic answer when the provider drops a placeholder', async () => {
    vi.stubGlobal('fetch', provider('I found one student on campus who teaches writing in Skill Exchange.'))
    expect(await polishWithGemini({ kimi: 'k' }, 'who teaches writing', reply, digest)).toBeNull()
  })
})

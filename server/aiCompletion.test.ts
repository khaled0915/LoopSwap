import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiKeys, completeJson } from './aiCompletion.js'

function geminiBody(text: string) {
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) }
}
function openAiBody(text: string) {
  return { ok: true, json: async () => ({ choices: [{ message: { content: text } }] }) }
}
const fail = { ok: false, status: 429, json: async () => ({}) }

describe('completeJson provider chain', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns Gemini result without touching the fallback provider', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(geminiBody('{"a":1}'))
    vi.stubGlobal('fetch', fetchMock)
    expect(await completeJson({ gemini: 'g', kimi: 'k' }, 'p')).toEqual({ a: 1 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('generativelanguage.googleapis.com')
  })

  it('falls back to Kimi when Gemini quota fails', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(fail)
      .mockResolvedValueOnce(openAiBody('{"b":2}'))
    vi.stubGlobal('fetch', fetchMock)
    expect(await completeJson({ gemini: 'g', kimi: 'k' }, 'p')).toEqual({ b: 2 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const kimiCall = fetchMock.mock.calls[1]
    expect(String(kimiCall[0])).toBe('https://inference.verda.com/v1/chat/completions')
    const payload = JSON.parse((kimiCall[1] as { body: string }).body)
    expect(payload.model).toBe('kimi-k3-1-pro')
    expect(payload.reasoning_effort).toBe('low')
    expect((kimiCall[1] as { headers: Record<string,string> }).headers.authorization).toBe('Bearer k')
  })

  it('extracts JSON from markdown-fenced Kimi answers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(openAiBody('Sure!\n```json\n{"c":3}\n```')))
    expect(await completeJson({ kimi: 'k' }, 'p')).toEqual({ c: 3 })
  })

  it('returns null when both providers fail, preserving deterministic fallback', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fail))
    expect(await completeJson({ gemini: 'g', kimi: 'k' }, 'p')).toBeNull()
  })

  it('returns null immediately when no keys exist', async () => {
    vi.stubGlobal('fetch', vi.fn())
    expect(await completeJson({}, 'p')).toBeNull()
  })

  it('stops both providers at the shared deadline', async () => {
    const fetchMock = vi.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_resolve,reject) => {
      if (init.signal.aborted) reject(init.signal.reason)
      init.signal.addEventListener('abort',() => reject(init.signal.reason))
    }))
    vi.stubGlobal('fetch', fetchMock)
    const started = Date.now()
    expect(await completeJson({ gemini: 'g', kimi: 'k' }, 'p', 1024, AbortSignal.timeout(50))).toBeNull()
    expect(Date.now() - started).toBeLessThan(2000)
  })
})

describe('aiKeys', () => {
  const env = { GEMINI_API_KEY: 'g', KIMI_API_KEY: 'k' }

  it('is on by default and stays on for any value that is not off', () => {
    expect(aiKeys(env)).toMatchObject({ gemini: 'g', kimi: 'k' })
    for (const value of ['','on','true']) expect(aiKeys({ ...env, AI_FEATURES: value })).toBeTruthy()
  })

  it('returns no keys when AI is switched off or no key is set', () => {
    for (const value of ['off','OFF',' false ','0','no']) expect(aiKeys({ ...env, AI_FEATURES: value })).toBeUndefined()
    expect(aiKeys({})).toBeUndefined()
  })
})

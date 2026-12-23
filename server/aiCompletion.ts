// Shared AI completion chain for every LoopSwap AI feature (helper matching, project
// compatibility, Jarvis wording). Provider order: Gemini first, then Kimi K3.1 Pro
// (OpenAI-compatible, Verda inference by default) as the fallback. Both return parsed JSON
// or null; callers always keep their rule-based result when both providers fail.
// Never call this while holding a database connection: return a FollowUp from the write instead.
import type { PoolClient } from 'pg'

export type AiKeys = {
  gemini?: string
  kimi?: string
  kimiBaseUrl?: string
  kimiModel?: string
}
export type AiEnv = Partial<Record<'AI_FEATURES' | 'GEMINI_API_KEY' | 'KIMI_API_KEY' | 'KIMI_BASE_URL' | 'KIMI_MODEL',string>>

// AI work that starts after the write is committed and its connection is released. It may return
// a store step, which runs in its own short transaction. When the store step is required, its
// failure fails the request, so the client retries it.
export type FollowUp = {
  required?: boolean
  run: (signal: AbortSignal) => Promise<((db: PoolClient) => Promise<void>) | undefined>
}

const geminiModel = 'gemini-3.5-flash-lite'
const defaultKimiBase = 'https://inference.verda.com/v1'
const defaultKimiModel = 'kimi-k3-1-pro'
// The browser stops waiting after 10 seconds, so all providers together get 8.
export const aiDeadlineMs = 8000
const firstOfTwoMs = 5000

// AI_FEATURES=off stops every provider call. Unset, or any other value, leaves AI on.
export function aiKeys(env: AiEnv): AiKeys | undefined {
  if (/^(off|false|no|0)$/i.test(env.AI_FEATURES?.trim() ?? '')) return undefined
  if (!env.GEMINI_API_KEY && !env.KIMI_API_KEY) return undefined
  return { gemini: env.GEMINI_API_KEY, kimi: env.KIMI_API_KEY, kimiBaseUrl: env.KIMI_BASE_URL, kimiModel: env.KIMI_MODEL }
}

async function callGemini(apiKey: string, prompt: string, maxOutputTokens: number, signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens },
      }),
    })
    if (!response.ok) return null
    const body = await response.json() as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}

function extractJson(text: string): unknown {
  try { return JSON.parse(text) } catch { /* fall through to lenient extraction */ }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fenced) {
    try { return JSON.parse(fenced[1]) } catch { /* continue */ }
  }
  const braces = text.match(/\{[\s\S]*\}/)
  if (braces) {
    try { return JSON.parse(braces[0]) } catch { /* continue */ }
  }
  return null
}

async function callKimi(apiKey: string, baseUrl: string, model: string, prompt: string, maxOutputTokens: number,
  signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/,'')}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      signal,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You answer only with valid JSON matching the requested shape. No markdown fences, no commentary.' },
          { role: 'user', content: prompt },
        ],
        // Kimi reasons at max effort by default; low keeps latency inside the deadline and
        // leaves room for the answer itself — reasoning tokens count against max_tokens.
        reasoning_effort: 'low',
        temperature: 0.2,
        max_tokens: maxOutputTokens + 512,
      }),
    })
    if (!response.ok) return null
    const body = await response.json() as { choices?: { message?: { content?: string } }[] }
    const text = body.choices?.[0]?.message?.content
    return text ? extractJson(text) : null
  } catch {
    return null
  }
}

export async function completeJson(keys: AiKeys | undefined, prompt: string, maxOutputTokens = 1024,
  deadline: AbortSignal = AbortSignal.timeout(aiDeadlineMs)): Promise<unknown> {
  if (!keys) return null
  if (keys.gemini) {
    const signal = keys.kimi ? AbortSignal.any([deadline,AbortSignal.timeout(firstOfTwoMs)]) : deadline
    const result = await callGemini(keys.gemini, prompt, maxOutputTokens, signal)
    if (result !== null && result !== undefined) return result
    // Gemini failed — quota, outage or timeout. Fall through to Kimi.
  }
  if (!keys.kimi) return null
  return callKimi(keys.kimi, keys.kimiBaseUrl || defaultKimiBase, keys.kimiModel || defaultKimiModel, prompt, maxOutputTokens, deadline)
}

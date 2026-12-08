// Shared AI completion chain for every LoopSwap AI feature (helper matching, project
// compatibility, copilot polish). Provider order: Gemini first, then Kimi K3.1 Pro
// (OpenAI-compatible, Verda inference by default) as the fallback — so an exhausted
// Gemini quota never takes the AI features down. Both return parsed JSON or null;
// callers always keep their deterministic fallback when both providers fail.
// Privacy rule is unchanged regardless of provider: prompts are already pseudonymized
// by the callers — no student names, IDs or emails ever leave the server.

export type AiKeys = {
  gemini?: string
  kimi?: string
  kimiBaseUrl?: string
  kimiModel?: string
}

const geminiModel = 'gemini-3.5-flash-lite'
const defaultKimiBase = 'https://inference.verda.com/v1'
const defaultKimiModel = 'kimi-k3-1-pro'
const timeoutMs = 8000

function timedOut() {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  return { signal: controller.signal, done: () => clearTimeout(timeout) }
}

async function callGemini(apiKey: string, prompt: string, maxOutputTokens: number): Promise<unknown> {
  const { signal, done } = timedOut()
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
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
  } finally {
    done()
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

async function callKimi(apiKey: string, baseUrl: string, model: string, prompt: string, maxOutputTokens: number): Promise<unknown> {
  const { signal, done } = timedOut()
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
        // Kimi reasons at max effort by default; low keeps latency inside the 8s budget and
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
  } finally {
    done()
  }
}

// Accepts either the keys object or a bare Gemini key string (legacy call sites).
export async function completeJson(keys: AiKeys | string | undefined, prompt: string, maxOutputTokens = 1024): Promise<unknown> {
  const resolved: AiKeys = typeof keys === 'string' ? { gemini: keys } : keys ?? {}
  const gemini = resolved.gemini ?? process.env.GEMINI_API_KEY
  const kimi = resolved.kimi ?? process.env.KIMI_API_KEY
  if (gemini) {
    const result = await callGemini(gemini, prompt, maxOutputTokens)
    if (result !== null && result !== undefined) return result
    // Gemini failed — quota, outage or timeout. Fall through to Kimi.
  }
  if (kimi) {
    return await callKimi(kimi, resolved.kimiBaseUrl ?? process.env.KIMI_BASE_URL ?? defaultKimiBase,
      resolved.kimiModel ?? process.env.KIMI_MODEL ?? defaultKimiModel, prompt, maxOutputTokens)
  }
  return null
}

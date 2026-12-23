import { build } from 'vite'
import { expect, it, vi } from 'vitest'

// Builds the browser bundle in memory, as `npm run build` does, and reads what visitors would download.
it('ships no demo credentials, server secrets or guest database calls', async () => {
  vi.stubEnv('NODE_ENV','production')
  vi.stubEnv('VITE_SUPABASE_URL','http://bundle.test')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY','test-placeholder')
  const result = await build({ mode: 'production', logLevel: 'silent', build: { write: false } })
  vi.unstubAllEnvs()
  const outputs = (Array.isArray(result) ? result : [result]).flatMap(item => 'output' in item ? item.output : [])
  const text = outputs.map(file => file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : '').join('\n')
  expect(text).toContain('LoopSwap')
  expect(text).toContain('http://bundle.test')
  expect(text).not.toMatch(/(khaled|rafi|nusrat|tanvir)\d{3,}/i)
  expect(text).not.toContain('@loopswap.example')
  expect(text).not.toMatch(/loopswap_(read|save)|LOOPSWAP_DATABASE_URL|GEMINI_API_KEY|KIMI_API_KEY|AI_FEATURES/)
},120_000)

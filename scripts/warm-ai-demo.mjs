// Warms the AI Smart Matching demo: seeds semantically mismatched helper availability and a
// showcase request, then reads it so the server-side Gemini analysis is cached in ai_analysis.
// After running this once with GEMINI_API_KEY configured, the showcase demo shows real
// AI-generated explanations even if the AI quota is later exhausted.
//
// Usage:
//   local dev server (npm run dev with GEMINI_API_KEY set):
//     node scripts/warm-ai-demo.mjs
//   production (after deploy, GEMINI_API_KEY in Vercel env):
//     node scripts/warm-ai-demo.mjs https://loopswap.vercel.app
import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'

const base = process.argv[2] ?? 'http://127.0.0.1:5173'

async function saved(path) {
  try { return parseEnv(await readFile(path,'utf8')) } catch { return {} }
}

const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base)
const stack = local
  ? { ...await saved('.env.local'), ...await saved('.env.localstack.local') }
  : await saved('.env.local')
const credentials = await saved('.env.showcase.local')
const url = stack.VITE_SUPABASE_URL
const anon = stack.VITE_SUPABASE_ANON_KEY
if (!url || !anon) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in local env files.')

async function signIn(name) {
  const client = createClient(url,anon)
  const { data, error } = await client.auth.signInWithPassword({
    email: credentials[name.toUpperCase() + '_EMAIL'],
    password: credentials[name.toUpperCase() + '_PASSWORD'],
  })
  if (error) throw new Error(name + ' sign-in failed: ' + error.message)
  return data.session.access_token
}

async function dispatch(token, command, requestId = crypto.randomUUID()) {
  const response = await fetch(base + '/api/quick-help', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ requestId, command }),
  })
  if (!response.ok) throw new Error(command.type + ' failed: ' + response.status + ' ' + await response.text())
  return response.json()
}

async function read(token) {
  const response = await fetch(base + '/api/quick-help', { headers: { authorization: 'Bearer ' + token } })
  if (!response.ok) throw new Error('read failed: ' + response.status)
  return response.json()
}

const time = minutes => new Date(Date.now() + minutes * 60_000).toISOString()
const window = { availableFrom: time(5), availableUntil: time(7 * 24 * 60) }

// Helpers declare knowledge in THEIR OWN wording — deliberately different from the request wording,
// so only semantic AI matching (not exact strings) can connect them.
const helpers = [
  ['rafi', { topic: 'relational databases', courseCode: null, meetingMode: 'online', helpMode: 'both', defaultRateBdt: 150 }],
  ['nusrat', { topic: 'spreadsheet automation', courseCode: null, meetingMode: 'online', helpMode: 'volunteer', defaultRateBdt: null }],
  ['tanvir', { topic: 'engineering mathematics', courseCode: null, meetingMode: 'online', helpMode: 'paid', defaultRateBdt: 200 }],
]

console.log('Signing in showcase personas…')
const tokens = {}
for (const name of ['khaled','rafi','nusrat','tanvir']) tokens[name] = await signIn(name)

for (const [name, capability] of helpers) {
  await dispatch(tokens[name], { type: 'setAvailability', availability: { ...capability, ...window } })
  console.log('availability saved:', name, '→', capability.topic, '(' + capability.helpMode + ')')
}

const helpRequestId = crypto.randomUUID()
await dispatch(tokens.khaled, { type: 'createRequest', helpRequestId, request: {
  title: 'I am stuck on SQL joins — LEFT JOIN vs INNER JOIN',
  description: 'I am having trouble understanding SQL joins, particularly LEFT JOIN and INNER JOIN. ' +
    'When I join the enrollment and course tables, rows disappear and I cannot tell why.',
  topic: 'sql joins', courseCode: null, urgency: 'normal', durationMins: 15,
  meetingMode: 'online', compensation: 'either', maxBudgetBdt: 250, ...window,
} })
console.log('request posted as Khaled (wording: "sql joins" — no helper declared that exact topic)')

console.log('Reading as Khaled — this triggers the server-side Gemini analysis…')
let analysis
for (let attempt = 0; attempt < 6; attempt++) {
  const data = await read(tokens.khaled)
  const request = data.requests.find(item => item.id === helpRequestId)
  if (request?.recommendations.some(item => item.explanation || item.semantic)) { analysis = request; break }
  if (request && attempt >= 2) { analysis = request; break }
  await new Promise(resolve => setTimeout(resolve,2500))
}

if (!analysis) throw new Error('Request not visible after analysis wait.')
console.log('\nRecommendations for the demo request:')
for (const helper of analysis.recommendations) {
  console.log('-', helper.name, '| tier:', helper.tier, '| semantic:', helper.semantic,
    '| mode:', helper.helpMode, helper.defaultRateBdt ? '৳' + helper.defaultRateBdt : '')
  if (helper.explanation) console.log('  AI explanation:', helper.explanation)
}
const semantic = analysis.recommendations.filter(item => item.semantic)
if (semantic.length) {
  console.log('\nAI semantic matching is LIVE and cached — the demo survives quota exhaustion.')
} else if (analysis.recommendations.length) {
  console.log('\nOnly exact matches found. Check GEMINI_API_KEY is set on the dev server and rerun.')
} else {
  console.log('\nNo recommendations — AI may have failed; the deterministic fallback still works for the demo.')
}
console.log('Demo request id:', helpRequestId)

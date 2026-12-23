import { createServer } from 'node:http'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createAssistantHandler } from '../api/assistant'
import type { AssistantSnapshot } from '../src/lib/assistantContract'
import { uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('Copilot API with PostgreSQL', () => {
  const [student, other, noProfile] = Array.from({ length: 3 }, uuid)
  const profiles = [student, other]
  const realFetch = globalThis.fetch
  const server = createServer(createAssistantHandler(() => ({
    LOOPSWAP_DATABASE_URL: runtimeUrl,
    VITE_SUPABASE_URL: 'http://assistant-auth.test',
    VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder',
    // No GEMINI_API_KEY: tests exercise the deterministic brain, same as production fallback.
  })))
  let db: Pool | undefined
  let origin: string

  async function read(token: string): Promise<{ status: number; body: AssistantSnapshot & { error?: string } }> {
    const response = await fetch(origin + '/api/assistant', { headers: { authorization: 'Bearer ' + token } })
    return { status: response.status, body: await response.json() }
  }
  async function send(token: string, text: string, requestId = uuid()): Promise<{ status: number; body: AssistantSnapshot & { error?: string } }> {
    const response = await fetch(origin + '/api/assistant', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ requestId, command: { type: 'send', body: text } }),
    })
    return { status: response.status, body: await response.json() }
  }

  beforeAll(async () => {
    for (const value of [adminUrl!,runtimeUrl!]) {
      const url = new URL(value)
      if (url.hostname !== '127.0.0.1' || url.pathname !== '/loopswap_integration_test') {
        throw new Error('Use a disposable local loopswap_integration_test database.')
      }
    }
    db = new Pool({ connectionString: adminUrl })
    vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
      const url = new URL(args[0] instanceof Request ? args[0].url : String(args[0]))
      if (url.hostname !== 'assistant-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','')
      if (url.pathname !== '/auth/v1/user' || !token || ![...profiles,noProfile].includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {} })
    })
    for (const [index, userId] of profiles.entries()) {
      await db.query('insert into auth.users(id,email) values ($1,$2)', [userId,userId + '@campus.example'])
      await db.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3)',
        [userId,'campus','Copilot tester ' + index])
    }
    // The student carries real skills so composition and overlap have something genuine to use.
    await db.query(`insert into loopswap.student_profile_details(workspace_id,user_id,details)
      values ('campus',$1,$2::jsonb)`, [student, JSON.stringify({ teachSkills: ['python','matlab'], learnSkills: ['react'], program: 'CSE', faculty: 'FST' })])
    // A real open project from someone else that discovery may surface — it is the only one.
    await db.query(`insert into loopswap.project_posts(workspace_id,id,owner_id,title,description,category,objectives,
        required_skills,desired_roles,max_team_size,duration,availability,collaboration)
      values ('campus',$1,$2,'ML study group project','A machine learning project for the term.','Research',
        'reproduce a paper','{python,"machine learning"}','{analyst}',3,'8 weeks','weekends','either')`, [uuid(),other])
    await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not open.')
    origin = 'http://127.0.0.1:' + address.port
  })

  afterAll(async () => {
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()))
    await db?.end()
    vi.unstubAllGlobals()
  })

  it('rejects unauthenticated reads and students without a profile', async () => {
    expect((await read('wrong-token')).status).toBe(401)
    expect((await read(noProfile)).status).toBe(403)
  })

  it('answers a discovery message with refs pointing only at real rows', async () => {
    const result = await send(student,'find machine learning projects')
    expect(result.status).toBe(200)
    const messages = result.body.messages
    expect(messages.length).toBe(2)
    expect(messages[0].role).toBe('user')
    expect(messages[1].role).toBe('assistant')
    const refs = messages[1].refs
    // The fixture is shared with other suites, so additional real rows may surface — the
    // invariant that matters: the seeded project is found, and EVERY ref is a real row.
    const projectRef = refs.find(ref => ref.kind === 'project')
    expect(projectRef?.label).toBe('ML study group project')
    expect(projectRef?.href.startsWith('#explore/projects/')).toBe(true)
    expect(messages[1].body).toContain('ML study group project')
    for (const ref of refs.filter(ref => ref.id !== 'create' && ref.id !== 'explore')) {
      const table = ref.kind === 'project' ? 'project_posts' : ref.kind === 'community' ? 'community_posts'
        : ref.kind === 'quick-help' ? 'quick_help_requests' : 'intents'
      const { rows } = await db!.query(`select 1 from loopswap.${table} where workspace_id='campus' and id=$1`, [ref.id])
      expect(rows.length, `fabricated ${ref.kind} ref ${ref.id}`).toBe(1)
    }
  })

  it('composes drafts from the student real profile skills, never invented ones', async () => {
    const result = await send(student,'help me write a project post about a robotics club')
    expect(result.status).toBe(200)
    const reply = result.body.messages.at(-1)!
    expect(reply.draft?.service).toBe('projects')
    expect(reply.draft?.text).toContain('python')
    expect(reply.draft?.text).not.toContain('excel')
    expect(reply.refs[0].href).toBe('#create/projects')
  })

  it('is idempotent: a retried request id does not duplicate the exchange', async () => {
    const requestId = uuid()
    const first = await send(student,'how does quick help work',requestId)
    const second = await send(student,'how does quick help work',requestId)
    expect(second.status).toBe(200)
    expect(second.body.messages.length).toBe(first.body.messages.length)
    const userCopies = second.body.messages.filter(message => message.body === 'how does quick help work' && message.role === 'user')
    expect(userCopies.length).toBe(1)
  })

  it('enforces the daily limit and reports remaining messages', async () => {
    const before = await read(student)
    expect(before.body.remainingToday).toBeGreaterThan(0)
    // Fill the allowance directly so the test does not burn twenty Gemini-free round trips through the API.
    for (let index = 0; index < 20; index++) {
      await db!.query(`insert into loopswap.assistant_messages(workspace_id,user_id,role,body) values ('campus',$1,'user','filler')`, [student])
    }
    const after = await read(student)
    expect(after.body.remainingToday).toBe(0)
    const blocked = await send(student,'one more please')
    expect(blocked.status).toBe(429)
  }, 15000)

  it('keeps conversations private per student', async () => {
    const mine = await read(student)
    const theirs = await read(other)
    expect(mine.body.messages.length).toBeGreaterThan(0)
    expect(theirs.body.messages.length).toBe(0)
  })
})

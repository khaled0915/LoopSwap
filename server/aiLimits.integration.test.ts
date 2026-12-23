import { createServer, type Server } from 'node:http'
import { Pool } from 'pg'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createAssistantHandler } from '../api/assistant'
import { createProjectsHandler } from '../api/projects'
import { createQuickHelpHandler } from '../api/quick-help'
import { createExchangeHandler } from '../api/skill-exchange'
import type { AssistantSnapshot } from '../src/lib/assistantContract'
import type { CampusSnapshot } from '../src/lib/campusContract'
import type { ProjectsSnapshot } from '../src/lib/projectContract'
import { defaultDraft, uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL
type Service = 'assistant' | 'projects' | 'quick-help' | 'skill-exchange' | 'assistant-off' | 'projects-off' | 'quick-help-off'

describe.skipIf(!adminUrl || !runtimeUrl)('AI work and write limits with PostgreSQL', () => {
  const realFetch = globalThis.fetch
  const students = new Map<string,string>()
  const origins = {} as Record<Service,string>
  const servers: Server[] = []
  const prompts: string[] = []
  let provider: (prompt: string) => Promise<unknown> = async () => null
  let db: Pool

  async function student(createdAt = '2026-01-01T00:00:00Z') {
    const id = uuid()
    students.set(id,createdAt)
    await db.query('insert into auth.users(id,email) values ($1,$2)',[id,id + '@campus.example'])
    await db.query("insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,'campus','Limit tester')",[id])
    return id
  }
  const send = (service: Service, user: string, command?: object, requestId = uuid()) => realFetch(origins[service],{
    method: command ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
    body: command && JSON.stringify({ requestId, command }),
  })
  async function ok<T>(response: Promise<Response>) {
    const res = await response
    expect(res.status,res.ok ? undefined : await res.clone().text()).toBe(200)
    return await res.json() as T
  }
  async function burst(count: number, work: (index: number) => Promise<Response>) {
    const statuses = (await Promise.all(Array.from({ length: count },(_,index) => work(index)))).map(response => response.status)
    return { saved: statuses.filter(status => status === 200).length, limited: statuses.filter(status => status === 429).length }
  }
  const count = async (sql: string, ...values: unknown[]) => (await db.query<{ n: number }>(`select count(*)::int n from loopswap.${sql}`,values)).rows[0].n
  // Holds every provider call until released, so a test can look at the server while calls are in flight.
  function hold(answer: unknown) {
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    provider = async () => { await gate; return answer }
    return release
  }
  const openTransactions = async () => (await db.query<{ n: number }>(
    "select count(*)::int n from pg_stat_activity where usename='loopswap_api' and xact_start is not null")).rows[0].n

  const ask = (body: string) => ({ type: 'send', body })
  const project = () => ({ type: 'createPost', projectId: uuid(), post: {
    title: 'Limit test project', description: 'A project for the limit tests.', category: 'Research', objectives: 'Finish the tests.',
    requiredSkills: ['react'], desiredRoles: ['developer'], maxTeamSize: 3, duration: '4 weeks', availability: 'Evenings', collaboration: 'either' } })
  const application = (projectId: string) => ({ type: 'apply', projectId, application: {
    skills: ['react'], contribution: 'I can build screens.', experience: 'Two projects.', availability: 'Evenings', motivation: 'I want to learn.' } })
  const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  const window = (topic: string) => ({ topic, courseCode: null, meetingMode: 'online', availableFrom: time(5), availableUntil: time(90) })
  const help = (topic: string) => ({ type: 'createRequest', helpRequestId: uuid(), request: { ...window(topic), title: 'Limit test request',
    description: 'Context for the limit tests.', durationMins: 15, urgency: 'normal', compensation: 'free', maxBudgetBdt: null } })
  const swap = (offerSkill: string, needSkill: string, targetIntentId?: string) =>
    ({ type: 'post', post: { ...defaultDraft, id: uuid(), offerSkill, needSkill, targetIntentId } })
  const verdicts = { understanding: { mainSubject: 'Testing' }, verdicts: { A: { relevant: true, explanation: 'Close match.' } } }

  beforeAll(async () => {
    for (const value of [adminUrl!,runtimeUrl!]) {
      const url = new URL(value)
      if (url.hostname !== '127.0.0.1' || url.pathname !== '/loopswap_integration_test') {
        throw new Error('Use a disposable local loopswap_integration_test database.')
      }
    }
    db = new Pool({ connectionString: adminUrl })
    // Requests left open by finished suites would otherwise be analysed here too.
    await db.query("update loopswap.quick_help_requests set ai_analysis='{\"verdicts\":{}}' where ai_analysis is null")
    vi.stubGlobal('fetch',async (...args: Parameters<typeof fetch>) => {
      const url = new URL(args[0] instanceof Request ? args[0].url : String(args[0]))
      if (url.hostname === 'generativelanguage.googleapis.com') {
        const prompt = (JSON.parse(String(args[1]?.body)) as { contents: { parts: { text: string }[] }[] }).contents[0].parts[0].text
        prompts.push(prompt)
        const answer = await provider(prompt)
        return answer ? Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }) : Response.json({},{ status: 500 })
      }
      if (url.hostname !== 'ai-limits-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','') ?? ''
      return students.has(token)
        ? Response.json({ id: token, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', created_at: students.get(token), user_metadata: {} })
        : Response.json({ message: 'Invalid session' },{ status: 401 })
    })
    const env = { LOOPSWAP_DATABASE_URL: runtimeUrl, VITE_SUPABASE_URL: 'http://ai-limits-auth.test',
      VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder', GEMINI_API_KEY: 'integration-test-placeholder' }
    const off = { ...env, AI_FEATURES: 'off' }
    for (const [service,handler] of [
      ['assistant',createAssistantHandler(() => env)], ['assistant-off',createAssistantHandler(() => off)],
      ['projects',createProjectsHandler(() => env)], ['projects-off',createProjectsHandler(() => off)],
      ['quick-help',createQuickHelpHandler(() => env)], ['quick-help-off',createQuickHelpHandler(() => off)],
      ['skill-exchange',createExchangeHandler(() => env)],
    ] as const) {
      const server = createServer(handler)
      await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Test server did not open.')
      origins[service] = `http://127.0.0.1:${address.port}/api/${service.replace('-off','')}`
      servers.push(server)
    }
  })
  afterEach(async () => {
    provider = async () => null
    prompts.length = 0
    // Other suites expect no open public requests or posts from this one.
    await db.query('update loopswap.quick_help_requests set cancelled_at=now() where requester_id=any($1::uuid[]) and cancelled_at is null',[[...students.keys()]])
    await db.query("update loopswap.intents set status='withdrawn' where user_id=any($1::uuid[]) and status='open'",[[...students.keys()]])
  })
  afterAll(async () => {
    for (const server of servers) {
      server.closeAllConnections()
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
    await db?.end()
    vi.unstubAllGlobals()
  })

  describe('AI calls', () => {
    it('holds no database connection while providers are slow', async () => {
      const release = hold({ text: 'A polished answer.' })
      const people = await Promise.all(Array.from({ length: 6 },() => student()))
      // Six slow calls against a pool of two connections.
      const waiting = people.map(user => send('assistant',user,ask('how does quick help work')))
      await vi.waitFor(() => expect(prompts).toHaveLength(6),{ timeout: 5000 })
      expect(await openTransactions()).toBe(0)
      const started = Date.now()
      const early = await ok<AssistantSnapshot>(send('assistant',people[0]))
      expect(Date.now() - started).toBeLessThan(2000)
      // The message is already saved and visible; only the reply is still on its way.
      expect(early.messages.map(message => message.role)).toEqual(['user'])
      release()
      for (const response of waiting) {
        expect((await ok<AssistantSnapshot>(response)).messages.map(message => message.role)).toEqual(['user','assistant'])
      }
    })

    it('completes a message whose reply was never saved, without counting it twice', async () => {
      const user = await student()
      const requestId = uuid()
      await db.query("insert into loopswap.assistant_messages(workspace_id,id,user_id,role,body) values ('campus',$1,$2,'user','how does quick help work')",[requestId,user])
      const result = await ok<AssistantSnapshot>(send('assistant',user,ask('how does quick help work'),requestId))
      expect(result.messages.map(message => message.role)).toEqual(['user','assistant'])
      expect(result.remainingToday).toBe(19)
    })

    it('stores one message and one reply when the same request arrives several times at once', async () => {
      const user = await student()
      const requestId = uuid()
      await Promise.all(Array.from({ length: 5 },() => ok(send('assistant',user,ask('how does quick help work'),requestId))))
      const { messages } = await ok<AssistantSnapshot>(send('assistant',user))
      expect(messages.map(message => message.role)).toEqual(['user','assistant'])
    })

    it('publishes a project before its analysis and keeps it when the provider fails', async () => {
      const [owner,reader] = [await student(),await student()]
      const release = hold({ relatedSkills: ['vue'], complementarySkills: ['design'], summary: 'Needs a builder.' })
      const command = project()
      const waiting = send('projects',owner,command)
      await vi.waitFor(() => expect(prompts).toHaveLength(1))
      expect(await openTransactions()).toBe(0)
      expect((await ok<ProjectsSnapshot>(send('projects',reader))).projects.some(view => view.id === command.projectId)).toBe(true)
      release()
      await ok(waiting)
      const analysis = async (id: string) => (await db.query<{ value: { relatedSkills: string[] } | null }>('select ai_analysis value from loopswap.project_posts where id=$1',[id])).rows[0].value
      expect((await analysis(command.projectId))?.relatedSkills).toEqual(['vue'])

      provider = async () => { throw new Error('provider down') }
      const second = project()
      await ok(send('projects',owner,second))
      expect(await analysis(second.projectId)).toBeNull()
    })

    it('saves the rule-based application score first and refines it afterwards', async () => {
      const [owner,applicant] = [await student(),await student()]
      const command = project()
      await ok(send('projects-off',owner,command))
      const release = hold({ score: 42, explanation: 'Refined by the model.' })
      const waiting = send('projects',applicant,application(command.projectId))
      await vi.waitFor(() => expect(prompts).toHaveLength(1))
      const mine = (view: ProjectsSnapshot) => view.projects.find(item => item.id === command.projectId)?.myApplication?.compatibility
      const early = mine(await ok<ProjectsSnapshot>(send('projects',applicant)))
      expect(early?.matchedSkills).toEqual(['react'])
      expect(early?.explanation).not.toBe('Refined by the model.')
      release()
      expect(mine(await ok<ProjectsSnapshot>(waiting))).toMatchObject({ score: 42, explanation: 'Refined by the model.' })
    })

    it('analyses a help request once across parallel writes and retries a failure at most three times', async () => {
      const topic = 'analysis ' + uuid().slice(0,8)
      const [requester,helper,other] = [await student(),await student(),await student()]
      await ok(send('quick-help-off',helper,{ type: 'setAvailability', availability: window(topic) }))
      const release = hold(verdicts)
      const command = help(topic)
      const waiting = send('quick-help',requester,command)
      await vi.waitFor(() => expect(prompts).toHaveLength(1))
      expect(await openTransactions()).toBe(0)
      await ok(send('quick-help',other,{ type: 'setAvailability', availability: window('Unrelated') }))
      expect(prompts).toHaveLength(1)
      release()
      await ok(waiting)
      const analysis = async (id: string) => (await db.query<{ value: Record<string,unknown> }>('select ai_analysis value from loopswap.quick_help_requests where id=$1',[id])).rows[0].value
      expect(await analysis(command.helpRequestId)).toMatchObject({ verdicts: { [helper]: { relevant: true } } })

      provider = async () => null
      const failing = help(topic)
      await ok(send('quick-help',requester,failing))
      const again = () => ok(send('quick-help',other,{ type: 'setAvailability', availability: window('Unrelated') }))
      for (const attempts of [1,2,3]) {
        expect(await analysis(failing.helpRequestId)).toMatchObject({ attempts, failedAt: expect.any(String) })
        await db.query(`update loopswap.quick_help_requests set ai_analysis=ai_analysis || '{"failedAt":"2026-01-01T00:00:00Z"}' where id=$1`,[failing.helpRequestId])
        await again()
      }
      expect(prompts).toHaveLength(4)
      expect(await analysis(failing.helpRequestId)).toMatchObject({ attempts: 3 })
    })

    it('uses rule-based results after twenty AI items in a day', async () => {
      const owner = await student()
      for (let index = 0; index < 20; index++) {
        await db.query(`insert into loopswap.project_posts(workspace_id,id,owner_id,title,description,category,objectives,required_skills,desired_roles,max_team_size,duration,availability,collaboration,created_at)
          values ('campus',$1,$2,'Earlier project','Seeded earlier.','Research','Seeded.','{react}','{developer}',3,'4 weeks','Evenings','either',now()-interval '3 hours')`,[uuid(),owner])
      }
      await ok(send('projects',owner,project()))
      expect(prompts).toHaveLength(0)
    })

    it('makes no provider call when AI is switched off, and every feature still answers', async () => {
      const topic = 'Switched off ' + uuid().slice(0,8)
      const [owner,applicant] = [await student(),await student()]
      const answer = await ok<AssistantSnapshot>(send('assistant-off',owner,ask('how does quick help work')))
      expect(answer.messages.map(message => message.role)).toEqual(['user','assistant'])
      const command = project()
      await ok(send('projects-off',owner,command))
      const applied = await ok<ProjectsSnapshot>(send('projects-off',applicant,application(command.projectId)))
      expect(applied.projects.find(view => view.id === command.projectId)?.myApplication?.compatibility?.matchedSkills).toEqual(['react'])
      await ok(send('quick-help-off',applicant,{ type: 'setAvailability', availability: window(topic) }))
      await ok(send('quick-help-off',owner,help(topic)))
      expect(prompts).toHaveLength(0)
    })
  })

  describe('limits', () => {
    it('never lets a burst pass the daily Jarvis limit, and does not limit retries', async () => {
      const user = await student()
      const requestIds = Array.from({ length: 60 },() => uuid())
      expect(await burst(60,index => send('assistant-off',user,ask('how does quick help work'),requestIds[index]))).toEqual({ saved: 20, limited: 40 })
      expect(await count("assistant_messages where user_id=$1 and role='user'",user)).toBe(20)
      expect((await ok<AssistantSnapshot>(send('assistant-off',user))).remainingToday).toBe(0)
      const { rows: [saved] } = await db.query<{ id: string }>("select id from loopswap.assistant_messages where user_id=$1 and role='user' limit 1",[user])
      await ok(send('assistant-off',user,ask('how does quick help work'),saved.id))
    },30_000)

    it('limits bursts of projects, applications, help requests and offers', async () => {
      const user = await student()
      expect(await burst(8,() => send('projects-off',user,project()))).toEqual({ saved: 3, limited: 5 })
      expect(await count('project_posts where owner_id=$1',user)).toBe(3)

      const owners = await Promise.all(Array.from({ length: 4 },() => student()))
      const projects = owners.flatMap(owner => Array.from({ length: 3 },() => ({ owner, command: project() })))
      for (const { owner,command } of projects) await ok(send('projects-off',owner,command))
      expect(await burst(12,index => send('projects-off',user,application(projects[index].command.projectId)))).toEqual({ saved: 10, limited: 2 })

      const topic = 'Burst ' + uuid().slice(0,8)
      expect(await burst(9,() => send('quick-help-off',user,help(topic)))).toEqual({ saved: 5, limited: 4 })
      expect(await count('quick_help_requests where requester_id=$1',user)).toBe(5)

      const requests = owners.flatMap(owner => Array.from({ length: 3 },() => ({ owner, command: help(topic) })))
      for (const { owner,command } of requests) await ok(send('quick-help-off',owner,command))
      expect(await burst(12,index => send('quick-help-off',user,{ type: 'offerHelp', helpRequestId: requests[index].command.helpRequestId, proposedFeeBdt: null })))
        .toEqual({ saved: 10, limited: 2 })
    },30_000)

    it('limits swap posts, and gives direct requests the higher limit', async () => {
      const [user,partner] = [await student(),await student()]
      const tag = uuid().slice(0,8)
      const limited = await burst(8,index => send('skill-exchange',user,swap(`teach-${tag}-${index}`,`learn-${tag}-${index}`)))
      expect(limited).toEqual({ saved: 5, limited: 3 })
      const target = swap(`alpha-${tag}`,`beta-${tag}`)
      await ok(send('skill-exchange',partner,target))
      const refused = await send('skill-exchange',user,swap('more-' + tag,'other-' + tag))
      expect(refused.status).toBe(429)
      expect(await refused.json()).toEqual({ error: 'You have reached the limit of 5 swap posts an hour. Please try again later.' })
      // A direct request still works after five posts, because its own limit is ten.
      await ok(send('skill-exchange',user,swap(`beta-${tag}`,`alpha-${tag}`,target.post.id)))
      await db.query("insert into loopswap.intents select (jsonb_populate_record(i,jsonb_build_object('id',gen_random_uuid(),'status','withdrawn'))).* from loopswap.intents i, generate_series(1,4) where i.id=$1",[target.post.id])
      await db.query("update loopswap.intents set user_id=$1 where user_id=$2 and status='withdrawn'",[user,partner])
      expect((await send('skill-exchange',user,swap(`beta-${tag}`,`alpha-${tag}`,target.post.id))).status).toBe(429)
    },30_000)

    it('counts chat messages across services together', async () => {
      const [user,partner] = [await student(),await student()]
      const tag = uuid().slice(0,8)
      const target = swap(`gamma-${tag}`,`delta-${tag}`)
      await ok(send('skill-exchange',partner,target))
      const view = await ok<CampusSnapshot>(send('skill-exchange',user,swap(`delta-${tag}`,`gamma-${tag}`,target.post.id)))
      const ringId = view.market.rings[0].id
      await ok(send('skill-exchange',partner,{ type: 'accept', ringId }))
      const command = project()
      await ok(send('projects-off',user,command))
      expect(await burst(20,() => send('skill-exchange',user,{ type: 'sendMessage', ringId, text: 'Ring hello' }))).toEqual({ saved: 20, limited: 0 })
      expect(await burst(15,() => send('projects-off',user,{ type: 'sendMessage', projectId: command.projectId, text: 'Team hello' }))).toEqual({ saved: 10, limited: 5 })
      // Another student's allowance is separate.
      await ok(send('skill-exchange',partner,{ type: 'sendMessage', ringId, text: 'Still fine' }))
    },30_000)

    it('halves the limits during an account’s first day', async () => {
      const fresh = await student(new Date(Date.now() - 60_000).toISOString())
      expect((await ok<AssistantSnapshot>(send('assistant-off',fresh))).remainingToday).toBe(10)
      expect(await burst(5,() => send('projects-off',fresh,project()))).toEqual({ saved: 2, limited: 3 })
      const refused = await send('projects-off',fresh,project())
      expect((await refused.json() as { error: string }).error).toContain('Limits are lower during your first day.')
      const older = await student(new Date(Date.now() - 25 * 60 * 60_000).toISOString())
      expect((await ok<AssistantSnapshot>(send('assistant-off',older))).remainingToday).toBe(20)
    })
  })
})

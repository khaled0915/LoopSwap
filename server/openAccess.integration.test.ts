import { createServer } from 'node:http'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createAssistantHandler } from '../api/assistant'
import { createCommunityHandler } from '../api/community'
import { createLeaderboardHandler } from '../api/leaderboard'
import { createProjectsHandler } from '../api/projects'
import { createQuickHelpHandler } from '../api/quick-help'
import { createExchangeHandler } from '../api/skill-exchange'
import type { CampusSnapshot } from '../src/lib/campusContract'
import type { CommunitySnapshot } from '../src/lib/communityContract'
import { emptyProfileDetails } from '../src/lib/profileDetails'
import type { ProjectsSnapshot } from '../src/lib/projectContract'
import type { QuickHelpSnapshot } from '../src/lib/quickHelpContract'
import { defaultDraft, uuid } from '../src/lib/skillExchange'
import { aiubName } from '../src/lib/universities'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL
const services = ['skill-exchange','quick-help','community','projects','leaderboard','assistant'] as const
type Service = typeof services[number]

describe.skipIf(!adminUrl || !runtimeUrl)('open access for confirmed students with PostgreSQL', () => {
  const [visitor, aiubStudent, legacy, newcomer, showcase] = Array.from({ length: 5 }, uuid)
  const [unconfirmed, unconfirmedNew, unconfirmedShowcase] = Array.from({ length: 3 }, uuid)
  const confirmed = [visitor, aiubStudent, legacy, newcomer, showcase]
  const waiting = [unconfirmed, unconfirmedNew, unconfirmedShowcase]
  const emailFor = (id: string) => id + (id === aiubStudent ? '@student.aiub.edu' : id === showcase ? '@loopswap.example' : '@mail.example')
  const env = () => ({ LOOPSWAP_DATABASE_URL: runtimeUrl, VITE_SUPABASE_URL: 'http://open-access-auth.test',
    VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder' })
  const handlers = {
    'skill-exchange': createExchangeHandler(env), 'quick-help': createQuickHelpHandler(env), community: createCommunityHandler(env),
    projects: createProjectsHandler(env), leaderboard: createLeaderboardHandler(env), assistant: createAssistantHandler(env),
  }
  const server = createServer((req,res) => { void handlers[req.url!.split('/')[2].split('?')[0] as Service](req,res) })
  const realFetch = globalThis.fetch
  const tag = uuid().slice(0,8)
  let db: Pool
  let origin: string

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
      if (url.hostname !== 'open-access-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','') ?? ''
      if (![...confirmed,...waiting].includes(token)) return Response.json({ message: 'Invalid session' },{ status: 401 })
      return Response.json({ id: token, aud: 'authenticated', email: emailFor(token), user_metadata: {},
        ...(confirmed.includes(token) ? { email_confirmed_at: '2026-01-01T00:00:00Z' } : {}) })
    })
    for (const id of [...confirmed,...waiting]) await db.query('insert into auth.users(id,email) values ($1,$2)', [id,emailFor(id)])
    for (const [id,workspace,name] of [[aiubStudent,'campus','Aiub student'],[legacy,'campus','Legacy student'],[visitor,'campus','Visiting student'],
      [showcase,'showcase','Showcase visitor'],[unconfirmed,'campus','Waiting student'],[unconfirmedShowcase,'showcase','Waiting showcase']]) {
      await db.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3)', [id,workspace,name])
    }
    await new Promise<void>(resolve => server.listen(0,'127.0.0.1',resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not open.')
    origin = 'http://127.0.0.1:' + address.port
  })

  afterAll(async () => {
    if (server.listening) {
      server.closeAllConnections()
      await new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve()))
    }
    await db?.end()
    vi.unstubAllGlobals()
  })

  const send = (service: Service, user: string, command?: object, query = '') => realFetch(origin + '/api/' + service + query, {
    method: command ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + user, 'Content-Type': 'application/json' },
    body: command && JSON.stringify({ requestId: uuid(), command }),
  })
  async function ok<T>(service: Service, user: string, command?: object, query?: string) {
    const response = await send(service,user,command,query)
    expect(response.status,response.ok ? undefined : await response.text()).toBe(200)
    return await response.json() as T
  }
  const save = (user: string, details: object, name = 'Saved name') =>
    send('skill-exchange',user,{ type: 'updateProfile', name, details: { ...emptyProfileDetails, ...details } })
  const load = async (user: string) => (await ok<CampusSnapshot>('skill-exchange',user)).profile!.details!
  const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString()
  const window = () => ({ topic: 'topic ' + tag, courseCode: null, meetingMode: 'online', availableFrom: time(5), availableUntil: time(90) })

  it('rejects an unconfirmed email on every service, for reads and writes', async () => {
    for (const service of services) for (const user of waiting) {
      for (const command of [undefined,{ type: 'profile', name: 'Not confirmed' }]) {
        const response = await send(service,user,command)
        expect(response.status,service).toBe(403)
        expect((await response.json() as { error: string }).error).toBe('Confirm your email address to use LoopSwap.')
      }
    }
    expect((await db.query('select 1 from loopswap.profiles where user_id=$1',[unconfirmedNew])).rowCount).toBe(0)
  })

  it('lets a confirmed student with any email join and use every service', async () => {
    await ok('skill-exchange',newcomer,{ type: 'profile', name: 'New student' })
    expect((await save(newcomer,{ university: 'BRAC University', program: 'Physics' },'New student')).status).toBe(200)
    const posted = await ok<CampusSnapshot>('skill-exchange',newcomer,{ type: 'post',
      post: { ...defaultDraft, id: uuid(), offerSkill: 'optics ' + tag, needSkill: 'latex ' + tag } })
    expect(posted.workspace).toBe('campus')
    expect(posted.market.intents.some(intent => intent.userId === newcomer)).toBe(true)
    await ok('quick-help',newcomer,{ type: 'setAvailability', availability: { ...window(), helpMode: 'volunteer', defaultRateBdt: null } })
    const helpRequestId = uuid()
    const help = await ok<QuickHelpSnapshot>('quick-help',newcomer,{ type: 'createRequest', helpRequestId, request: { ...window(),
      topic: 'own ' + tag, title: 'Lens question', description: 'Context', urgency: 'normal', durationMins: 15, compensation: 'free', maxBudgetBdt: null } })
    expect(help.requests.map(request => request.id)).toContain(helpRequestId)
    // Other suites expect no public requests from strangers, so leave none behind.
    await ok('quick-help',newcomer,{ type: 'cancelRequest', helpRequestId })
    const projectId = uuid()
    const projects = await ok<ProjectsSnapshot>('projects',newcomer,{ type: 'createPost', projectId, post: { title: 'Optics bench', description: 'Build a small optics bench.',
      category: 'Other', objectives: 'Build it', requiredSkills: ['optics'], desiredRoles: ['builder'], maxTeamSize: 3, duration: '2 weeks', availability: 'Evenings', collaboration: 'either' } })
    expect(projects.projects.find(project => project.id === projectId)?.ownerUniversity).toBe('BRAC University')
    const postId = uuid()
    const community = await ok<CommunitySnapshot>('community',newcomer,{ type: 'createPost', postId, post: { type: 'question', title: 'How do lenses focus?',
      description: 'A question from another university.', category: 'Other', courseName: null, courseCode: null } })
    expect(community.posts.find(post => post.id === postId)).toMatchObject({ own: true, authorUniversity: 'BRAC University', authorProgram: 'Physics' })
    await ok('community',newcomer,{ type: 'addReply', postId, replyId: uuid(), text: 'Adding a detail.' })
    await ok('leaderboard',newcomer)
    await ok('assistant',newcomer,{ type: 'send', body: 'find optics projects' })
  })

  it('saves AIUB students against the program list and everyone else as free text', async () => {
    const program = 'Bachelor of Business Administration'
    expect((await save(aiubStudent,{ university: ' aiub ', program, faculty: 'Forged faculty' })).status).toBe(200)
    expect(await load(aiubStudent)).toMatchObject({ university: aiubName, program, faculty: 'Faculty of Business Administration' })
    expect((await save(aiubStudent,{ university: 'AIUB', program: 'Astronomy' })).status).toBe(400)
    expect(await load(aiubStudent)).toMatchObject({ program })

    expect((await save(visitor,{ university: '  University   of Dhaka ', program: 'Astronomy', faculty: 'Forged faculty' })).status).toBe(200)
    expect(await load(visitor)).toMatchObject({ university: 'University of Dhaka', program: 'Astronomy', faculty: '' })
    // The same program name elsewhere does not turn the student into an AIUB student.
    expect((await save(visitor,{ university: 'University of Dhaka', program })).status).toBe(200)
    expect(await load(visitor)).toMatchObject({ university: 'University of Dhaka', program, faculty: '' })
    expect((await save(legacy,{ university: '', program: 'Astronomy' })).status).toBe(400)
    expect((await save(visitor,{ university: 'x'.repeat(101), program })).status).toBe(400)
  })

  it('keeps profiles from before the university field, including saves from an older app version', async () => {
    const stored = { studentId: '25-00000-1', department: 'CSE', batch: 'Spring 25', faculty: 'Faculty of Science and Technology',
      program: 'BSc in Computer Science and Engineering', teachSkills: ['sql'], learnSkills: [], courses: ['CSC 1'], helpTopics: [],
      availability: 'Evenings', meetingPreference: 'online' }
    await db.query('insert into loopswap.student_profile_details(workspace_id,user_id,details) values ($1,$2,$3)', ['campus',legacy,stored])
    expect(await load(legacy)).toEqual({ ...emptyProfileDetails, ...stored })
    const { university: _university, ...older } = { ...emptyProfileDetails, ...stored, department: '' }
    const command = { type: 'updateProfile', name: 'Legacy student', details: { ...older, availability: 'Weekends' } }
    await ok('skill-exchange',legacy,command)
    expect(await load(legacy)).toEqual({ ...emptyProfileDetails, ...stored, availability: 'Weekends', university: aiubName })

    await save(visitor,{ university: 'University of Dhaka', program: 'Astronomy' })
    await ok('skill-exchange',visitor,{ ...command, name: 'Visiting student', details: { ...older, program: 'Astronomy' } })
    expect(await load(visitor)).toMatchObject({ university: 'University of Dhaka', program: 'Astronomy', faculty: '' })
  })

  it('shows the university to others without exposing private fields', async () => {
    await save(visitor,{ university: 'University of Dhaka', program: 'Astronomy', studentId: 'PRIVATE-ID', availability: 'PRIVATE-TIME', courses: ['PRIVATE-COURSE'] },'Visiting student')
    await ok('skill-exchange',visitor,{ type: 'post', post: { ...defaultDraft, id: uuid(), offerSkill: 'stars ' + tag, needSkill: 'piano ' + tag } })
    await ok('quick-help',visitor,{ type: 'setAvailability', availability: { ...window(), topic: 'stars ' + tag, helpMode: 'volunteer', defaultRateBdt: null } })
    const helpRequestId = uuid()
    const exchange = await ok<CampusSnapshot>('skill-exchange',aiubStudent)
    const help = await ok<QuickHelpSnapshot>('quick-help',aiubStudent,{ type: 'createRequest', helpRequestId, request: { ...window(), topic: 'stars ' + tag,
      title: 'Star charts', description: 'Context', urgency: 'normal', durationMins: 15, compensation: 'free', maxBudgetBdt: null } })
    expect(exchange.market.intents.find(intent => intent.userId === visitor)).toMatchObject({ userUniversity: 'University of Dhaka', userProgram: 'Astronomy' })
    expect(help.requests.find(request => request.id === helpRequestId)?.recommendations).toEqual([
      expect.objectContaining({ id: visitor, university: 'University of Dhaka' })])
    const invited = await ok<QuickHelpSnapshot>('quick-help',aiubStudent,{ type: 'inviteHelpers', helpRequestId, helperIds: [visitor], responseMins: 30 })
    expect(invited.requests.find(request => request.id === helpRequestId)?.invitations[0].helperUniversity).toBe('University of Dhaka')
    const helper = await ok<QuickHelpSnapshot>('quick-help',visitor)
    expect(helper.discovery?.find(request => request.id === helpRequestId)?.requesterUniversity).toBe(aiubName)
    for (const body of [exchange.market,help,invited]) expect(JSON.stringify(body)).not.toMatch(/PRIVATE-|mail\.example/)
  })

  it('keeps showcase and campus apart', async () => {
    const postId = uuid()
    const post = { type: 'discussion', title: 'Showcase only thread', description: 'Visible in the showcase only.', category: 'Other', courseName: null, courseCode: null }
    const board = await ok<CommunitySnapshot>('community',showcase,{ type: 'createPost', postId, post, workspace: 'campus' })
    expect(board.workspace).toBe('showcase')
    expect(board.posts.map(item => item.id)).toContain(postId)
    expect((await ok<CommunitySnapshot>('community',visitor)).posts.map(item => item.id)).not.toContain(postId)
    expect((await ok<CommunitySnapshot>('community',visitor,undefined,'?post=' + postId)).thread).toBeNull()
    const market = (await ok<CampusSnapshot>('skill-exchange',showcase)).market
    expect(market.intents.some(intent => [visitor,newcomer].includes(intent.userId))).toBe(false)
    expect((await ok<ProjectsSnapshot>('projects',showcase)).projects.some(project => project.ownerId === newcomer)).toBe(false)
  })
})

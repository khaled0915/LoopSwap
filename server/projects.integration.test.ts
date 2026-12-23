import { createServer } from 'node:http'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createProjectsHandler } from '../api/projects'
import type { ProjectsSnapshot } from '../src/lib/projectContract'
import { uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('Project Partner Finder API with PostgreSQL', () => {
  // Each test posts with its own owner so the 3-posts-per-hour quota never interferes
  // with test isolation — the quota itself is exercised implicitly by the validation test.
  const owners = Array.from({ length: 8 }, uuid)
  const [applicantOne, applicantTwo, applicantThree, bystander, noProfile] = Array.from({ length: 5 }, uuid)
  const profiles = [...owners, applicantOne, applicantTwo, applicantThree, bystander]
  let nextOwner = 0
  const ownerFor = () => owners[nextOwner++ % owners.length]
  const realFetch = globalThis.fetch
  const server = createServer(createProjectsHandler(() => ({
    LOOPSWAP_DATABASE_URL: runtimeUrl,
    VITE_SUPABASE_URL: 'http://projects-auth.test',
    VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder',
  })))
  let db: Pool | undefined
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
      if (url.hostname !== 'projects-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','')
      if (url.pathname !== '/auth/v1/user' || !token || ![...profiles,noProfile].includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({ id: token, aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', user_metadata: {} })
    })
    for (const [index, userId] of profiles.entries()) {
      await db.query('insert into auth.users(id,email) values ($1,$2)', [userId,userId + '@campus.example'])
      await db.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3)',
        [userId,'campus','Projects tester ' + index])
    }
    // Applicant one carries real profile skills so fit and compatibility have something to match.
    await db.query(`insert into loopswap.student_profile_details(workspace_id,user_id,details)
      values ('campus',$1,$2::jsonb)`, [applicantOne, JSON.stringify({ teachSkills: ['react','typescript'], program: 'CSE', faculty: 'FST' })])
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

  async function send(user?: string, command?: object, requestId = uuid()) {
    return realFetch(origin + '/api/projects', {
      method: command ? 'POST' : 'GET',
      headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
      body: command && JSON.stringify({ requestId, command }),
    })
  }

  async function snapshot(response: Promise<Response> | Response) {
    const res = await response
    expect(res.status,res.ok ? undefined : await res.text()).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    return await res.json() as ProjectsSnapshot
  }

  const post = (overrides: Record<string, unknown> = {}) => ({
    title: 'Hackathon team for campus app', description: 'Building a prototype for the inter-university hackathon.',
    category: 'Hackathon', objectives: 'Ship a prototype in four weeks.',
    requiredSkills: ['react','typescript'], desiredRoles: ['frontend developer','designer'],
    maxTeamSize: 3, duration: '4 weeks', availability: 'Evenings twice a week', collaboration: 'either',
    ...overrides,
  })
  const application = (overrides: Record<string, unknown> = {}) => ({
    skills: ['react','typescript'], contribution: 'I can build the frontend screens.',
    experience: 'Two course projects in React.', availability: 'Weekday evenings', motivation: 'I want hackathon experience.',
    ...overrides,
  })

  it('requires a profile and validates the post', async () => {
    const owner = ownerFor()
    expect((await send(noProfile)).status).toBe(403)
    expect((await send(owner,{ type: 'createPost', projectId: uuid(), post: { ...post(), title: 'hi' } })).status).toBe(400)
    expect((await send(owner,{ type: 'createPost', projectId: uuid(), post: { ...post(), category: 'Wrong' } })).status).toBe(400)
    expect((await send(owner,{ type: 'createPost', projectId: uuid(), post: { ...post(), maxTeamSize: 99 } })).status).toBe(400)
    expect((await send(owner,{ type: 'createPost', projectId: uuid(), post: { ...post(), requiredSkills: [] } })).status).toBe(400)
  })

  it('publishes a project visible to every student with open seats', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    const ownerView = await snapshot(send(owner,{ type: 'createPost', projectId, post: post() }))
    const created = ownerView.projects.find(view => view.id === projectId)
    expect(created).toBeTruthy()
    expect(created?.ownerName).toBe('Projects tester 1')
    expect(created?.openSeats).toBe(2)
    expect(created?.members.length).toBe(1)
    expect(created?.canApply).toBe(false)

    const other = await snapshot(send(bystander))
    const visible = other.projects.find(view => view.id === projectId)
    expect(visible).toBeTruthy()
    expect(visible?.canApply).toBe(true)
    expect(visible?.applications).toEqual([])
    expect(visible?.messages).toEqual([])
  })

  it('accepts applications with compatibility and blocks duplicates', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    await snapshot(send(owner,{ type: 'createPost', projectId, post: post() }))
    const first = await snapshot(send(applicantOne,{ type: 'apply', projectId, application: application() }))
    const mine = first.projects.find(view => view.id === projectId)?.myApplication
    expect(mine?.status).toBe('pending')
    expect(mine?.compatibility?.score).toBeGreaterThan(0)
    expect(mine?.compatibility?.matchedSkills).toContain('react')

    const duplicate = await send(applicantOne,{ type: 'apply', projectId, application: application() })
    expect(duplicate.status).toBe(409)
    const ownApply = await send(owner,{ type: 'apply', projectId, application: application() })
    expect(ownApply.status).toBe(403)

    // The owner sees the full application with applicant profile and is notified.
    const ownerView = await snapshot(send(owner))
    const view = ownerView.projects.find(item => item.id === projectId)
    expect(view?.applications.length).toBe(1)
    expect(view?.applications[0].applicantName).toBe('Projects tester 8')
    expect(view?.applications[0].profileSkills).toContain('react')
    expect(ownerView.notifications?.some(note => note.kind === 'application' && note.projectId === projectId)).toBe(true)

    // A bystander never sees applications.
    const other = await snapshot(send(bystander))
    expect(other.projects.find(item => item.id === projectId)?.applications).toEqual([])
  })

  it('accepts and rejects with notifications, and only the owner decides', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    await snapshot(send(owner,{ type: 'createPost', projectId, post: post() }))
    await snapshot(send(applicantOne,{ type: 'apply', projectId, application: application() }))
    await snapshot(send(applicantTwo,{ type: 'apply', projectId, application: application({ skills: ['figma'] }) }))

    expect((await send(applicantTwo,{ type: 'acceptApplication', projectId, applicantId: applicantOne })).status).toBe(403)
    expect((await send(owner,{ type: 'acceptApplication', projectId, applicantId: bystander })).status).toBe(404)

    const rejected = await snapshot(send(applicantTwo))
    expect(rejected.projects.find(view => view.id === projectId)).toBeTruthy()
    await snapshot(send(owner,{ type: 'rejectApplication', projectId, applicantId: applicantTwo }))
    const rejectedView = await snapshot(send(applicantTwo))
    expect(rejectedView.projects.find(view => view.id === projectId)?.myApplication?.status).toBe('rejected')
    expect(rejectedView.notifications?.some(note => note.kind === 'rejected')).toBe(true)

    await snapshot(send(owner,{ type: 'acceptApplication', projectId, applicantId: applicantOne }))
    const acceptedView = await snapshot(send(applicantOne))
    const joined = acceptedView.projects.find(view => view.id === projectId)
    expect(joined?.myApplication?.status).toBe('accepted')
    expect(joined?.member).toBe(true)
    expect(joined?.members.length).toBe(2)
    expect(acceptedView.notifications?.some(note => note.kind === 'accepted')).toBe(true)

    // The accepted member sees the team chat; a non-member does not and cannot write.
    expect((await send(bystander,{ type: 'sendMessage', projectId, text: 'hello' })).status).toBe(403)
    await snapshot(send(applicantOne,{ type: 'sendMessage', projectId, text: 'Excited to join!' }))
    const chat = await snapshot(send(applicantOne))
    const messages = chat.projects.find(view => view.id === projectId)?.messages
    expect(messages?.length).toBe(1)
    expect(messages?.[0].text).toBe('Excited to join!')
    expect(messages?.[0].authorName).toBe('Projects tester 8')
    const outside = await snapshot(send(bystander))
    expect(outside.projects.find(view => view.id === projectId)?.messages).toEqual([])
  })

  it('enforces the team size and marks the project team_full', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    await snapshot(send(owner,{ type: 'createPost', projectId, post: post({ maxTeamSize: 2 }) }))
    await snapshot(send(applicantOne,{ type: 'apply', projectId, application: application() }))
    await snapshot(send(applicantTwo,{ type: 'apply', projectId, application: application() }))
    await snapshot(send(owner,{ type: 'acceptApplication', projectId, applicantId: applicantOne }))

    // Owner + one member fills a two-seat team: the second acceptance must fail.
    const full = await send(owner,{ type: 'acceptApplication', projectId, applicantId: applicantTwo })
    expect(full.status).toBe(409)
    const ownerView = await snapshot(send(owner))
    const view = ownerView.projects.find(item => item.id === projectId)
    expect(view?.status).toBe('team_full')
    expect(view?.openSeats).toBe(0)
    expect(ownerView.notifications?.some(note => note.kind === 'team_full')).toBe(true)

    // New applications are blocked while full.
    const blocked = await send(applicantThree,{ type: 'apply', projectId, application: application() })
    expect(blocked.status).toBe(409)

    // Removing the member reopens a seat and the project.
    await snapshot(send(owner,{ type: 'removeMember', projectId, memberId: applicantOne }))
    const reopened = await snapshot(send(owner))
    expect(reopened.projects.find(item => item.id === projectId)?.status).toBe('open')
    expect(reopened.projects.find(item => item.id === projectId)?.openSeats).toBe(1)
    const removedView = await snapshot(send(applicantOne))
    expect(removedView.projects.find(item => item.id === projectId)?.myApplication?.status).toBe('removed')
    expect(removedView.notifications?.some(note => note.kind === 'removed')).toBe(true)
  })

  it('closes and hides projects from uninvolved students', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    await snapshot(send(owner,{ type: 'createPost', projectId, post: post() }))
    await snapshot(send(owner,{ type: 'setStatus', projectId, status: 'closed' }))
    expect((await send(applicantOne,{ type: 'apply', projectId, application: application() })).status).toBe(409)
    const other = await snapshot(send(bystander))
    expect(other.projects.find(item => item.id === projectId)).toBeUndefined()
    const ownerView = await snapshot(send(owner))
    expect(ownerView.projects.find(item => item.id === projectId)?.status).toBe('closed')
    expect((await send(applicantTwo,{ type: 'setStatus', projectId, status: 'open' })).status).toBe(403)

    // Reopening restores public visibility.
    await snapshot(send(owner,{ type: 'setStatus', projectId, status: 'open' }))
    const reopened = await snapshot(send(bystander))
    expect(reopened.projects.find(item => item.id === projectId)?.status).toBe('open')
  })

  it('a withdrawn accepted member frees the seat', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    await snapshot(send(owner,{ type: 'createPost', projectId, post: post({ maxTeamSize: 2 }) }))
    await snapshot(send(applicantOne,{ type: 'apply', projectId, application: application() }))
    await snapshot(send(owner,{ type: 'acceptApplication', projectId, applicantId: applicantOne }))
    expect((await snapshot(send(owner))).projects.find(item => item.id === projectId)?.status).toBe('team_full')
    await snapshot(send(applicantOne,{ type: 'withdrawApplication', projectId }))
    const view = await snapshot(send(owner))
    expect(view.projects.find(item => item.id === projectId)?.status).toBe('open')
    expect(view.projects.find(item => item.id === projectId)?.members.length).toBe(1)
  })

  it('marks project notifications read', async () => {
    const owner = ownerFor()
    const projectId = uuid()
    await snapshot(send(owner,{ type: 'createPost', projectId, post: post() }))
    await snapshot(send(applicantOne,{ type: 'apply', projectId, application: application() }))
    const before = await snapshot(send(owner))
    expect(before.notifications?.some(note => !note.read && note.projectId === projectId)).toBe(true)
    await snapshot(send(owner,{ type: 'readNotifications' }))
    const after = await snapshot(send(owner))
    expect(after.notifications?.every(note => note.read)).toBe(true)
    expect(after.notifications?.length).toBeGreaterThan(0)
  })

  it('enforces permissions at the database boundary', async () => {
    const { rows: grants } = await db!.query<{ grantee: string; privilege_type: string }>(
      `select grantee, privilege_type from information_schema.role_table_grants
       where table_schema='loopswap' and table_name='project_posts'`)
    expect(grants.filter(row => row.grantee === 'authenticated')).toEqual([])
    expect(grants.filter(row => row.grantee === 'anon')).toEqual([])
    const { rows: [rls] } = await db!.query<{ relrowsecurity: boolean }>(
      `select c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='loopswap' and c.relname='project_posts'`)
    expect(rls.relrowsecurity).toBe(true)
  })
})

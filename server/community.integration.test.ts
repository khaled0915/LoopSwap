import { createServer } from 'node:http'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createCommunityHandler } from '../api/community'
import type { CommunityPostType, CommunitySnapshot } from '../src/lib/communityContract'
import { uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('Community Board API with PostgreSQL', () => {
  const [author, peer, outsider, unconfirmed, showcase, noProfile, flood] = Array.from({ length: 7 }, uuid)
  const profiles = [author, peer, outsider, unconfirmed, showcase, flood]
  const realFetch = globalThis.fetch
  const server = createServer(createCommunityHandler(() => ({
    LOOPSWAP_DATABASE_URL: runtimeUrl,
    VITE_SUPABASE_URL: 'http://community-auth.test',
    VITE_SUPABASE_ANON_KEY: 'integration-test-placeholder',
  })))
  let db: Pool | undefined
  let origin: string

  function emailFor(userId: string) {
    if (userId === showcase) return userId + '@loopswap.example'
    if (userId === outsider) return userId + '@campus.example'
    return userId + '@student.aiub.edu'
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
      if (url.hostname !== 'community-auth.test') return realFetch(...args)
      const token = new Headers(args[1]?.headers).get('Authorization')?.replace('Bearer ','')
      if (url.pathname !== '/auth/v1/user' || !token || ![...profiles,noProfile].includes(token)) {
        return Response.json({ message: 'Invalid session' },{ status: 401 })
      }
      return Response.json({
        id: token,
        aud: 'authenticated',
        email: emailFor(token),
        ...(token === unconfirmed ? {} : { email_confirmed_at: '2026-01-01T00:00:00Z' }),
        user_metadata: {},
      })
    })
    for (const userId of [...profiles,noProfile]) {
      await db.query('insert into auth.users(id,email) values ($1,$2)', [userId,emailFor(userId)])
    }
    const profileRows = [
      [author,'campus','Community author'],
      [peer,'campus','Community peer'],
      [outsider,'campus','Community outsider'],
      [unconfirmed,'campus','Unconfirmed student'],
      [showcase,'showcase','Showcase student'],
      [flood,'campus','Flood tester'],
    ] as const
    for (const [userId,workspace,name] of profileRows) {
      await db.query('insert into loopswap.profiles(user_id,workspace_id,display_name) values ($1,$2,$3)', [userId,workspace,name])
    }
    const identityRows = [
      [author,'campus',{ studentId: '22-11111-1', batch: 'Spring 22', program: 'BSc in Computer Science and Engineering', faculty: 'Faculty of Science and Technology' }],
      [peer,'campus',{ studentId: '22-22222-1', batch: 'Spring 22', program: 'Bachelor of Business Administration', faculty: 'Faculty of Business Administration' }],
    ] as const
    for (const [userId,workspace,details] of identityRows) {
      await db.query('insert into loopswap.student_profile_details(workspace_id,user_id,details) values ($1,$2,$3)', [workspace,userId,details])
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

  async function send(user?: string, command?: object, requestId = uuid(), query = '') {
    return realFetch(origin + '/api/community' + query, {
      method: command ? 'POST' : 'GET',
      headers: { ...(user ? { Authorization: 'Bearer ' + user } : {}), 'Content-Type': 'application/json' },
      body: command && JSON.stringify({ requestId, command }),
    })
  }

  async function snapshot(response: Promise<Response> | Response) {
    const res = await response
    expect(res.status,res.ok ? undefined : await res.text()).toBe(200)
    expect(res.headers.get('cache-control')).toContain('no-store')
    return await res.json() as CommunitySnapshot
  }

  const read = (user: string, query = '') => snapshot(send(user,undefined,uuid(),query))
  const detail = (user: string, postId: string) => read(user,'?post=' + postId)

  const postDraft = {
    type: 'question',
    title: 'Why does this SQL join duplicate rows?',
    description: 'Comparing primary keys in two tables with an inner join.',
    category: 'Academic Course',
    courseName: 'Database Management',
    courseCode: 'CSC 2108',
  } as const
  const { type: _draftType, ...editDraft } = postDraft
  const createCommand = (postId: string, type: CommunityPostType = 'question') => ({
    type: 'createPost', postId, post: { ...postDraft, type },
  })
  const replyText = 'The join repeats rows because the child table has multiple matching keys.'

  it('validates confirmed identity, input and workspace isolation', async () => {
    expect(await send()).toHaveProperty('status',401)
    expect(await send(uuid())).toHaveProperty('status',401)
    expect(await send(noProfile)).toHaveProperty('status',403)
    expect(await send(outsider)).toHaveProperty('status',200)
    expect(await send(unconfirmed)).toHaveProperty('status',403)

    for (const post of [
      { ...postDraft, title: 'bad' },
      { ...postDraft, category: 'Not a category' },
      { ...postDraft, courseName: null },
      { ...postDraft, courseName: '  ' },
    ]) {
      expect(await send(author,{ type: 'createPost', postId: uuid(), post })).toHaveProperty('status',400)
    }
    const nonAcademic = { ...postDraft, category: 'Business and Finance', courseName: null }
    expect(await send(peer,{ type: 'createPost', postId: uuid(), post: nonAcademic })).toHaveProperty('status',200)

    const postId = uuid()
    const spoofed = { ...createCommand(postId), workspace: 'showcase', authorId: showcase }
    const created = await snapshot(send(author,spoofed))
    expect(created.workspace).toBe('campus')
    const summary = created.posts.find(post => post.id === postId)
    expect(summary).toMatchObject({ own: true, authorName: 'Community author', status: 'unresolved',
      authorProgram: 'BSc in Computer Science and Engineering', authorFaculty: 'Faculty of Science and Technology' })
    for (const key of ['authorId','userId','email','reason','reporterId']) expect(summary).not.toHaveProperty(key)
    expect(JSON.stringify(summary)).not.toContain(author)
    expect(JSON.stringify(summary)).not.toContain('@student.aiub.edu')
    expect(JSON.stringify(summary)).not.toContain('22-11111-1')
    expect(JSON.stringify(summary)).not.toContain('Spring 22')
    expect(await send(author,{ type: 'addReply', postId, replyId: uuid(), text: 'x' })).toHaveProperty('status',400)

    const showcaseView = await detail(showcase,postId)
    expect(showcaseView.thread).toBeNull()
    expect(showcaseView.posts).toEqual([])
    expect(await send(showcase,{ type: 'editPost', postId, post: editDraft })).toHaveProperty('status',404)
    expect(await send(showcase,{ type: 'addReply', postId, replyId: uuid(), text: replyText })).toHaveProperty('status',404)

    const showcasePostId = uuid()
    await snapshot(send(showcase,createCommand(showcasePostId)))
    expect((await read(author)).posts.some(post => post.id === showcasePostId)).toBe(false)
    expect((await read(showcase)).posts.some(post => post.id === showcasePostId)).toBe(true)
  })

  it('replays writes, protects authorship and resolves exactly one reply', async () => {
    const postId = uuid()
    const create = createCommand(postId)
    const createKey = uuid()
    const replayed = await Promise.all([send(author,create,createKey),send(author,create,createKey)])
    expect(replayed.map(response => response.status)).toEqual([200,200])
    expect((await read(author)).posts.filter(post => post.id === postId)).toHaveLength(1)
    const conflicting = { ...create, post: { ...create.post, title: 'A changed but valid community title' } }
    expect(await send(author,conflicting,createKey)).toHaveProperty('status',409)

    const replyA = uuid()
    const replyB = uuid()
    const ownReply = uuid()
    for (const command of [
      { type: 'editPost', postId, post: editDraft },
      { type: 'deletePost', postId },
      { type: 'closePost', postId },
      { type: 'reopenPost', postId },
      { type: 'acceptReply', postId, replyId: replyA },
    ]) expect(await send(peer,command)).toHaveProperty('status',403)

    await snapshot(send(peer,{ type: 'addReply', postId, replyId: replyA, text: replyText }))
    await snapshot(send(peer,{ type: 'addReply', postId, replyId: replyB, text: 'Use a smaller example and compare the row counts.' }))
    await snapshot(send(author,{ type: 'addReply', postId, replyId: ownReply, text: 'I reproduced it with two child rows.' }))
    const crossDepartment = (await detail(author,postId)).thread!
    expect(crossDepartment.replies.find(reply => reply.id === replyA)).toMatchObject({
      authorName: 'Community peer', authorProgram: 'Bachelor of Business Administration', authorFaculty: 'Faculty of Business Administration' })
    expect(JSON.stringify(crossDepartment.replies)).not.toContain('22-22222-1')
    expect(await send(author,{ type: 'acceptReply', postId, replyId: ownReply })).toHaveProperty('status',409)

    const otherPostId = uuid()
    const otherReplyId = uuid()
    await snapshot(send(author,createCommand(otherPostId)))
    await snapshot(send(peer,{ type: 'addReply', postId: otherPostId, replyId: otherReplyId, text: replyText }))
    expect(await send(author,{ type: 'acceptReply', postId, replyId: otherReplyId })).toHaveProperty('status',404)

    const acceptA = { type: 'acceptReply', postId, replyId: replyA }
    const acceptB = { type: 'acceptReply', postId, replyId: replyB }
    const keyA = uuid()
    const keyB = uuid()
    const race = await Promise.all([send(author,acceptA,keyA),send(author,acceptB,keyB)])
    expect(race.map(response => response.status).sort()).toEqual([200,409])
    const winnerIndex = race.findIndex(response => response.ok)
    const acceptedReply = [replyA,replyB][winnerIndex]
    const acceptedKey = [keyA,keyB][winnerIndex]
    const acceptedCommand = [acceptA,acceptB][winnerIndex]
    const resolved = (await detail(author,postId)).thread!
    expect(resolved.status).toBe('resolved')
    expect(resolved.replies.filter(reply => reply.accepted).map(reply => reply.id)).toEqual([acceptedReply])
    expect(await send(peer,{ type: 'addReply', postId, replyId: uuid(), text: replyText })).toHaveProperty('status',409)
    expect(await send(peer,{ type: 'deleteReply', postId, replyId: acceptedReply })).toHaveProperty('status',409)
    expect(await send(author,acceptedCommand,acceptedKey)).toHaveProperty('status',200)

    const reopened = await snapshot(send(author,{ type: 'reopenPost', postId },uuid(),'?post=' + postId))
    expect(reopened.thread).toMatchObject({ status: 'unresolved' })
    expect(reopened.thread?.replies.some(reply => reply.accepted)).toBe(false)
    const editedDraft = { ...editDraft, title: 'Why does this inner join duplicate rows?' }
    const edited = await snapshot(send(author,{ type: 'editPost', postId, post: editedDraft },uuid(),'?post=' + postId))
    expect(edited.thread).toMatchObject({ title: editedDraft.title, status: 'unresolved', edited: true })

    const minePosts = await read(author,'?mine=posts')
    const mineReplies = await read(peer,'?mine=replies')
    expect(minePosts.posts.find(post => post.id === postId)).toMatchObject({ replyCount: 3, status: 'unresolved' })
    expect(mineReplies.posts.find(post => post.id === postId)).toMatchObject({ replyCount: 3, replied: true })
    await snapshot(send(author,{ type: 'deletePost', postId }))
    expect((await detail(author,postId)).thread).toBeNull()

    const discussionId = uuid()
    const discussionReplyId = uuid()
    await snapshot(send(author,createCommand(discussionId,'discussion')))
    expect((await detail(author,discussionId)).thread).toMatchObject({ type: 'discussion', status: 'active' })
    await snapshot(send(peer,{ type: 'addReply', postId: discussionId, replyId: discussionReplyId, text: replyText }))
    expect(await send(author,{ type: 'acceptReply', postId: discussionId, replyId: discussionReplyId })).toHaveProperty('status',409)
    expect((await snapshot(send(author,{ type: 'closePost', postId: discussionId },uuid(),'?post=' + discussionId))).thread)
      .toMatchObject({ status: 'closed' })
    expect((await snapshot(send(author,{ type: 'reopenPost', postId: discussionId },uuid(),'?post=' + discussionId))).thread)
      .toMatchObject({ status: 'active' })
  })

  it('deduplicates helpful reactions and private reports', async () => {
    const postId = uuid()
    const replyId = uuid()
    await snapshot(send(author,createCommand(postId)))
    const helpful = { type: 'setHelpful', postId, replyId: null, helpful: true }
    const repeated = await Promise.all(Array.from({ length: 3 },() => send(peer,helpful)))
    expect(repeated.map(response => response.status)).toEqual([200,200,200])
    expect((await detail(peer,postId)).thread).toMatchObject({ helpfulCount: 1, viewerHelpful: true })
    expect((await detail(flood,postId)).thread).toMatchObject({ helpfulCount: 1, viewerHelpful: false })
    await snapshot(send(peer,{ type: 'setHelpful', postId, replyId: null, helpful: false }))
    expect((await detail(peer,postId)).thread).toMatchObject({ helpfulCount: 0, viewerHelpful: false })

    await snapshot(send(peer,{ type: 'addReply', postId, replyId, text: replyText }))
    await snapshot(send(flood,{ type: 'setHelpful', postId, replyId, helpful: true }))
    const thread = (await detail(flood,postId)).thread!
    expect(thread.replies.find(reply => reply.id === replyId)).toMatchObject({ helpfulCount: 1, viewerHelpful: true })

    const reason = 'Private moderation note ' + postId.slice(0,8)
    const report = { type: 'reportPost', postId, reason }
    const firstReport = await send(peer,report)
    const secondReport = await send(peer,report)
    expect(firstReport).toHaveProperty('status',200)
    expect(secondReport).toHaveProperty('status',200)
    expect((await detail(peer,postId)).thread?.viewerReported).toBe(true)
    expect((await detail(flood,postId)).thread?.viewerReported).toBe(false)
    const exposed = JSON.stringify((await detail(author,postId)).thread)
    expect(exposed).not.toContain(reason)
    expect(exposed).not.toContain('reporterId')
    expect(exposed).not.toContain('reason')
    const { rows: [reportCount] } = await db!.query<{ count: number }>(
      'select count(*)::int count from loopswap.community_reports where workspace_id=$1 and post_id=$2 and reporter_id=$3',
      ['campus',postId,peer])
    expect(reportCount.count).toBe(1)

    const { rows } = await db!.query<{ relrowsecurity: boolean; guest: boolean; browser: boolean }>(`
      select c.relrowsecurity, has_table_privilege('anon',c.oid,'select,insert,update,delete') guest,
        has_table_privilege('authenticated',c.oid,'select,insert,update,delete') browser
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='loopswap' and c.relname in ('community_posts','community_replies','community_reactions','community_reports')`)
    expect(rows).toHaveLength(4)
    for (const row of rows) expect(row).toEqual({ relrowsecurity: true, guest: false, browser: false })
    const { rows: [permissions] } = await db!.query<{ editable: boolean }>(`
      select has_table_privilege('loopswap_api','loopswap.community_reports','update,delete') editable`)
    expect(permissions.editable).toBe(false)
  })

  it('serializes per-student post quotas', async () => {
    const commands = Array.from({ length: 7 },() => ({
      type: 'createPost', postId: uuid(), post: { ...postDraft, title: 'A valid quota test community post' },
    }))
    const responses = await Promise.all(commands.map(command => send(flood,command)))
    expect(responses.filter(response => response.status === 200)).toHaveLength(5)
    expect(responses.filter(response => response.status === 429)).toHaveLength(2)
    const own = (await read(flood)).posts.filter(post => commands.some(command => command.postId === post.id))
    expect(own).toHaveLength(5)
    expect(own.every(post => post.own)).toBe(true)

    const successful = commands[responses.findIndex(response => response.status === 200)]
    await snapshot(send(flood,{ type: 'deletePost', postId: successful.postId }))
    expect(await send(flood,createCommand(uuid()))).toHaveProperty('status',429)
  })
})

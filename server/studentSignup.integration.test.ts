import { readFile } from 'node:fs/promises'
import { Pool, type PoolClient } from 'pg'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { uuid } from '../src/lib/skillExchange'

const adminUrl = process.env.LOOPSWAP_TEST_ADMIN_URL
const runtimeUrl = process.env.LOOPSWAP_TEST_RUNTIME_URL

describe.skipIf(!adminUrl || !runtimeUrl)('student signup restriction with PostgreSQL', () => {
  const legacyUser = uuid()
  let db: Pool
  let client: PoolClient
  let script: string

  beforeAll(async () => {
    for (const value of [adminUrl!,runtimeUrl!]) {
      const url = new URL(value)
      if (url.hostname !== '127.0.0.1' || url.pathname !== '/loopswap_integration_test') {
        throw new Error('Use a disposable local loopswap_integration_test database.')
      }
    }
    db = new Pool({ connectionString: adminUrl })
    // The other suites insert non-AIUB fixtures, so the restriction only exists inside a rolled-back transaction.
    script = (await readFile('supabase/student_signup.sql','utf8')).replace(/^(begin|commit);$/gm,'')
  })

  beforeEach(async () => {
    client = await db.connect()
    await client.query('begin')
    // The skill exchange suite leaves the four showcase accounts behind. Free their addresses inside this
    // rolled-back transaction, so signing up with one reaches the restriction in any suite order.
    await client.query("update auth.users set email=id || '@renamed.example' where lower(email) like '%@loopswap.example'")
    await client.query('insert into auth.users(id,email) values ($1,$2)',[legacyUser,'legacy@campus.example'])
    await client.query(script)
    await client.query(script)
  })

  afterEach(async () => {
    await client.query('rollback')
    client.release()
  })

  afterAll(async () => { await db?.end() })

  async function signUp(email: string, appMetadata?: object) {
    await client.query('savepoint signup')
    await client.query('set constraints all deferred')
    try {
      const id = uuid()
      await client.query('insert into auth.users(id,email) values ($1,$2)',[id,email])
      if (appMetadata) {
        await client.query(`update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data,'{}') || $2::jsonb
          where id=$1`,[id,JSON.stringify(appMetadata)])
      }
      await client.query('set constraints all immediate')
      await client.query('release savepoint signup')
      return 'accepted'
    } catch (error) {
      await client.query('rollback to savepoint signup')
      expect((error as { code?: string }).code).toBe('23514')
      expect((error as Error).message).toBe('Use an AIUB student email to create an account.')
      return 'rejected'
    }
  }

  it('accepts AIUB student addresses, including uppercase domains', async () => {
    expect(await signUp('25-12345-1@student.aiub.edu')).toBe('accepted')
    expect(await signUp('25-54321-2@STUDENT.AIUB.EDU')).toBe('accepted')
  })

  it('rejects external and look-alike addresses', async () => {
    for (const email of ['student@campus.example','faculty@aiub.edu','x@student.aiub.edu.example.com','x@sub.student.aiub.edu']) {
      expect(await signUp(email),email).toBe('rejected')
    }
  })

  it('accepts showcase addresses only when the admin API adds their app metadata after the insert', async () => {
    expect(await signUp('khaled@loopswap.example')).toBe('rejected')
    expect(await signUp('rafi@loopswap.example',{ loopswap_showcase: false })).toBe('rejected')
    expect(await signUp('Rafi@LoopSwap.example',{ loopswap_showcase: true })).toBe('accepted')
    expect(await signUp('intruder@loopswap.example',{ loopswap_showcase: true })).toBe('rejected')
  })

  it('leaves existing accounts and their updates unchanged', async () => {
    await client.query(`update auth.users set raw_app_meta_data = '{"provider":"email"}' where id=$1`,[legacyUser])
    await client.query('set constraints all immediate')
    const { rows } = await client.query<{ email: string }>('select email from auth.users where id=$1',[legacyUser])
    expect(rows).toEqual([{ email: 'legacy@campus.example' }])
  })
})

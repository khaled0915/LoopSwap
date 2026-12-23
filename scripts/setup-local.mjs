import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'

const stackEnv = '.env.localstack.local'
const showcaseEnv = '.env.showcase.local'
const names = ['khaled','rafi','nusrat','tanvir']

async function saved(path) {
  try { return parseEnv(await readFile(path,'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw error
  }
}

function loopback(value, protocols, port) {
  const url = value ? new URL(value) : null
  if (!url || !protocols.includes(url.protocol) || !['localhost','127.0.0.1'].includes(url.hostname) || url.port !== port) {
    throw new Error('Use the loopback endpoints printed by the local Supabase CLI.')
  }
  return url
}

async function setup() {
  let input = ''
  for await (const chunk of process.stdin) input += chunk.toString()
  const status = parseEnv(input)
  const api = loopback(status.API_URL,['http:','https:'],'54321')
  const dbUrl = loopback(status.DB_URL,['postgresql:','postgres:'],'54322')
  const publicKey = status.PUBLISHABLE_KEY || status.ANON_KEY
  if (!publicKey) throw new Error('Pipe Supabase CLI status in env format into this script.')
  const localAdminKey = status.SECRET_KEY || status.SERVICE_ROLE_KEY

  const previousConfig = await saved(stackEnv)
  const runtime = new URL(dbUrl)
  runtime.username = 'loopswap_api'
  const previousPassword = previousConfig.LOOPSWAP_DATABASE_URL && new URL(previousConfig.LOOPSWAP_DATABASE_URL).password
  const password = previousPassword && /^[a-f0-9]{48}$/.test(previousPassword) ? previousPassword : randomBytes(24).toString('hex')
  runtime.password = password

  const credentials = await saved(showcaseEnv)
  for (const name of names) {
    const field = name.toUpperCase() + '_PASSWORD'
    if (!/^[a-f0-9]{24}$/.test(credentials[field] ?? '')) credentials[field] = randomBytes(12).toString('hex')
  }
  await writeFile(showcaseEnv, names.map(name => {
    const prefix = name.toUpperCase()
    return prefix + '_EMAIL=' + name + '@loopswap.example\n' + prefix + '_PASSWORD=' + credentials[prefix + '_PASSWORD']
  }).join('\n') + '\n', { mode: 0o600 })

  const db = new pg.Client({ connectionString: dbUrl.href })
  const auth = createClient(api.href,publicKey,{ auth:{ persistSession:false,autoRefreshToken:false } })
  const admin = localAdminKey && createClient(api.href,localAdminKey,{
    auth:{ persistSession:false,autoRefreshToken:false,storageKey:'loopswap.setup.admin' },
  })
  const sql = async file => db.query(await readFile(new URL('../supabase/' + file,import.meta.url),'utf8'))
  await db.connect()
  try {
    for (const file of ['schema.sql','skill_exchange.sql','multi_offer.sql','quick_help.sql','quick_help_sessions.sql','quick_help_relay.sql','student_profiles.sql','contribution_events.sql','community_board.sql','community_course_name.sql','quick_help_compensation.sql','quick_help_availability_depth.sql','quick_help_invitations.sql','quick_help_notifications.sql','quick_help_offers.sql','project_partner.sql','assistant.sql']) {
      await sql(file)
    }
    // Generated hexadecimal above. PostgreSQL DDL does not accept bind variables for role passwords.
    await db.query("alter role loopswap_api login password '" + password + "'")
    for (const name of names) {
      const email = name + '@loopswap.example'
      const password = credentials[name.toUpperCase() + '_PASSWORD']
      const { rows: [existing] } = await db.query('select id,email_confirmed_at from auth.users where lower(email)=$1',[email])
      if (existing && existing.email_confirmed_at && admin) {
        const updated = await admin.auth.admin.updateUserById(existing.id,{ password })
        if (updated.error) throw new Error('Could not update the local showcase password for ' + name + '.')
      }
      if (!existing || !existing.email_confirmed_at) {
        if (!admin) throw new Error('Local Supabase status must include its admin key to provision showcase accounts.')
        const provisioned = existing
          ? await admin.auth.admin.updateUserById(existing.id,{ email_confirm: true, password })
          : await admin.auth.admin.createUser({ email,password,email_confirm: true,app_metadata:{ loopswap_showcase:true } })
        if (provisioned.error) throw new Error('Could not provision the local showcase account for ' + name + '.')
      }
      const result = await auth.auth.signInWithPassword({ email,password })
      if (result.error || !result.data.session) {
        throw new Error('Could not sign in as ' + name + ': ' + (result.error?.message ?? 'Local showcase session was not returned.'))
      }
    }
    await sql('student_signup.sql')
    await sql('showcase.sql')
    await sql('showcase_identity.sql')
  } finally { await db.end() }

  await writeFile(stackEnv, 'VITE_SUPABASE_URL=' + api.origin + '\nVITE_SUPABASE_ANON_KEY=' + publicKey +
    '\nLOOPSWAP_DATABASE_URL=' + runtime.href + '\n',{ mode:0o600 })
  console.log('Local skill exchange ready. Run npm run dev:local. Demo credentials are in ' + showcaseEnv + '.')
}

try { await setup() } catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

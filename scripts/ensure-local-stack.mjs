import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { win32 } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseEnv } from 'node:util'

const stackEnv = '.env.localstack.local'
const nativeStart = 'SUPABASE_EXPERIMENTAL_STACK=1 supabase start --runtime native --preparation on-demand'

function listening(url) {
  return new Promise(resolve => {
    const socket = connect({ host: url.hostname, port: Number(url.port), timeout: 1500 })
    const done = open => { socket.destroy(); resolve(open) }
    socket.once('connect',() => done(true)).once('timeout',() => done(false)).once('error',() => done(false))
  })
}

async function endpoints() {
  let env
  try { env = parseEnv(await readFile(stackEnv,'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const urls = [env.VITE_SUPABASE_URL,env.LOOPSWAP_DATABASE_URL].map(value => value && URL.parse(value))
  return urls.every(url => url?.port && ['localhost','127.0.0.1'].includes(url.hostname)) ? urls : []
}

const urls = await endpoints()
const running = async () => (await Promise.all(urls.map(listening))).every(Boolean)

if (!urls.length) console.log('No local Supabase stack is configured in ' + stackEnv + '. Follow "Run the full stack locally" in README.md.')
else if (await running()) console.log('Local Supabase is running.')
else {
  console.log('Local Supabase is not running. Starting it…')
  const hiddenOutput = { stdio: 'ignore', timeout: 180000 }
  // wsl.exe --cd is unreliable across WSL versions, so cd inside the shell instead.
  // path.win32.sep avoids literal backslashes; converts E:\repo to /mnt/e/repo.
  const parts = process.cwd().split(win32.sep)
  const wslCwd = '/mnt/' + parts[0][0].toLowerCase() + '/' + parts.slice(1).join('/')
  const started = process.platform === 'win32'
    ? spawnSync('wsl.exe',['--','bash','-lc','cd "' + wslCwd + '" && ' + nativeStart],hiddenOutput)
    : spawnSync('npx',['supabase','start'],hiddenOutput)
  let ready = false
  for (let attempt = 0; started.status === 0 && attempt < 60 && !(ready = await running()); attempt++) await delay(1000)
  console.log(ready ? 'Local Supabase is running.'
    : 'Local Supabase did not start, so signed-in screens will show Disconnected. Try Demo still works on this device. Start the stack as described in README.md, then reload.')
}

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'

// A configured project: the guest demo must stay in the browser even when Supabase is available.
vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL','http://guest-demo.test')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY','test-placeholder')
})

const network = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
const storageKey = 'loopswap.market.v1'
const saved = () => JSON.parse(localStorage.getItem(storageKey)!) as { revision: number; market: { intents: { offerSkill: string }[] } }
const tab = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('link',{ name }))

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  sessionStorage.setItem('loopswap.mode','guest')
  vi.stubGlobal('scrollTo',() => {})
  vi.stubGlobal('fetch',network)
  network.mockClear()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

async function post(offer: string, need: string) {
  fireEvent.change(await screen.findByLabelText('Offered skill'),{ target: { value: offer } })
  fireEvent.change(screen.getByLabelText('Requested skill'),{ target: { value: need } })
  await act(async () => { fireEvent.click(screen.getByRole('button',{ name: 'Post swap request' })) })
}

it('runs every guest screen and saves a post without any network request', async () => {
  history.replaceState(null,'','/#create/exchange')
  const app = render(<App />)
  expect(screen.getByText('On this device')).toBeTruthy()
  expect(screen.queryByText('Live DB')).toBeNull()
  await post('Testing','Reviewing')
  expect(saved().market.intents.some(intent => intent.offerSkill === 'testing')).toBe(true)
  for (const name of ['Home','Explore','Create','Activity','Profile']) { tab(name); await screen.findByRole('main') }
  for (const hash of ['#explore/exchange','#explore/quick-help','#explore/community','#explore/projects','#leaderboard','#engine']) {
    await act(async () => { location.hash = hash; window.dispatchEvent(new Event('hashchange')) })
  }
  app.unmount()
  render(<App />)
  expect(saved().market.intents.some(intent => intent.offerSkill === 'testing')).toBe(true)
  expect(network).not.toHaveBeenCalled()
})

it('works offline', async () => {
  vi.spyOn(navigator,'onLine','get').mockReturnValue(false)
  history.replaceState(null,'','/#create/exchange')
  render(<App />)
  expect(screen.getByText('Offline')).toBeTruthy()
  await post('Testing','Reviewing')
  expect(saved().revision).toBe(2)
  expect(network).not.toHaveBeenCalled()
})

it('keeps the draft and refreshes when another tab changed the demo first', async () => {
  history.replaceState(null,'','/#create/exchange')
  render(<App />)
  await screen.findByLabelText('Offered skill')
  const other = saved()
  localStorage.setItem(storageKey,JSON.stringify({ ...other, revision: other.revision + 1 }))
  await post('Testing','Reviewing')
  expect(screen.getByRole('alert').textContent).toContain('Another tab changed this demo')
  expect((screen.getByLabelText('Offered skill') as HTMLInputElement).value).toBe('Testing')
  await act(async () => { fireEvent.click(screen.getByRole('button',{ name: 'Post swap request' })) })
  expect(saved().market.intents.some(intent => intent.offerSkill === 'testing')).toBe(true)
})

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import App from '../App'
import { emptyExchange } from '../lib/campusContract'
import { emptyProfileDetails } from '../lib/profileDetails'
import { uuid } from '../lib/skillExchange'

const mocks = vi.hoisted(() => ({
  notify: (_event: AuthChangeEvent, _session: Session | null) => {},
  signUp: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn(), resetPasswordForEmail: vi.fn(), updateUser: vi.fn(), verifyOtp: vi.fn(), resend: vi.fn(),
}))
vi.mock('../lib/supabase', async importOriginal => {
  vi.stubEnv('VITE_SUPABASE_URL','')
  return {
    ...await importOriginal<typeof import('../lib/supabase')>(),
    accountClient: { auth: { ...mocks, onAuthStateChange: (cb: typeof mocks.notify) => {
      mocks.notify = cb
      cb('INITIAL_SESSION',null)
      return { data: { subscription: { unsubscribe() {} } } }
    } } },
  }
})

beforeEach(() => {
  history.replaceState(null,'','/')
  sessionStorage.clear()
  localStorage.clear()
  vi.stubGlobal('scrollTo', () => {})
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks() })

function testSession(token: string, displayName?: string): Session {
  return { access_token: token, refresh_token:'fake-refresh-token', expires_in:3600, token_type:'bearer',
    user:{ id:uuid(),aud:'authenticated',app_metadata:{},user_metadata:{ display_name: displayName },
      created_at:'2026-12-04T00:00:00Z' } }
}

it('signs in a confirmed showcase account without an AIUB email badge', async () => {
  const session = testSession('showcase-session','Khaled')
  session.user.email = 'khaled@loopswap.example'
  session.user.email_confirmed_at = new Date().toISOString()
  mocks.signInWithPassword.mockImplementation(async () => { mocks.notify('SIGNED_IN',session); return { data:{ session },error:null } })
  vi.stubGlobal('fetch',vi.fn(async (path: string) => Response.json(path === '/api/quick-help'
    ? { workspace:'showcase',requests:[],availability:[],discovery:[] }
    : { profile:{ id:session.user.id,name:'Khaled' },workspace:'showcase',market:emptyExchange })))
  render(<App />)
  fireEvent.click(await screen.findByRole('button',{name:/Get started/}))
  fireEvent.change(await screen.findByLabelText('Email'),{target:{value:'khaled@loopswap.example'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Showcase Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
  await screen.findByRole('heading',{name:/Khaled/})
  expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email:'khaled@loopswap.example',password:'Showcase Password 28' })
  fireEvent.click(screen.getByRole('link',{name:'Open profile'}))
  await screen.findByText('Showcase demo account')
  expect(screen.queryByText(/AIUB email/)).toBeNull()
  expect(await screen.findByRole('link',{name:'Demo Tools'})).toBeTruthy()
})

it.each([
  ['25-12345-1@student.aiub.edu',true,true], ['25-12345-1@student.aiub.edu',false,false], ['sam@university.example',true,false],
])('shows the AIUB email badge only when it is true: %s, confirmed %s', async (email,confirmed,badge) => {
  const session = testSession('badge-session','Campus Student')
  session.user.email = email
  if (confirmed) session.user.email_confirmed_at = '2026-01-01T00:00:00Z'
  vi.stubGlobal('fetch',vi.fn(async (path: string) => Response.json(path === '/api/quick-help'
    ? { workspace:'campus',requests:[],availability:[],discovery:[] }
    : { profile:{ id:session.user.id,name:'Campus Student',details:{ ...emptyProfileDetails, university:'BRAC University', program:'Physics' } },
      workspace:'campus',market:emptyExchange })))
  history.replaceState(null,'','/#profile')
  render(<App />)
  act(() => mocks.notify('SIGNED_IN',session))
  await screen.findByRole('heading',{name:'Campus Student'})
  expect(!!screen.queryByText('AIUB email confirmed')).toBe(badge)
  expect(screen.getAllByText('BRAC University (self-declared)').length).toBeGreaterThan(0)
  expect(document.body.textContent).not.toMatch(/verified/i)
})

it('welcomes any student on the landing page without claims the product cannot support', async () => {
  render(<App />)
  await screen.findByText('Open to students from any university')
  expect(document.body.textContent).not.toMatch(/verified|100% free|zero tuition|happening on campus|AIUB students|sign up/i)
  fireEvent.click(screen.getByRole('button',{ name:/Explore the demo/ }))
  await screen.findByRole('combobox',{ name:'Demo identity' })
})

it('keeps signed-in drafts and the personal activity view separate from discovery', async () => {
  const session = testSession('fake-request-modes-session','Campus Student')
  vi.stubGlobal('fetch',vi.fn(async (path: string) => Response.json(path === '/api/quick-help'
    ? { workspace:'campus',requests:[],availability:[],discovery:[] }
    : { profile:{ id:session.user.id,name:'Campus Student' },workspace:'campus',market:emptyExchange })))
  render(<App />)
  act(() => mocks.notify('SIGNED_IN',session))
  await screen.findByRole('heading',{name:/Campus Student/})
  fireEvent.click(screen.getByRole('link',{name:'Rings'}))
  await screen.findByRole('heading',{name:'Post a swap'})
  fireEvent.click(screen.getByRole('button',{name:'Quick Help'}))
  fireEvent.change(await screen.findByRole('textbox',{name:'Request title'}),{target:{value:'Review a React handler'}})
  fireEvent.click(screen.getByRole('link',{name:'Explore'}))
  fireEvent.click(await screen.findByRole('link',{name:'My Requests'}))
  await screen.findByRole('heading',{name:'No swap requests yet'})
  expect(screen.queryByRole('group',{name:'Swap filters'})).toBeNull()
  fireEvent.click(screen.getByRole('link',{name:'Create'}))
  fireEvent.click(await screen.findByRole('button',{name:'Quick Help'}))
  expect((await screen.findByRole<HTMLInputElement>('textbox',{name:'Request title'})).value).toBe('Review a React handler')
})

it('reuses the Quick Help submission ID after reloading an unconfirmed write', async () => {
  const session = testSession('retry-session','Retry Student')
  const attempts: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
    if (path !== '/api/quick-help') {
      return Response.json({ profile:{ id:session.user.id,name:'Retry Student' },workspace:'campus',market:emptyExchange })
    }
    if (options?.method === 'POST') {
      const { requestId } = JSON.parse(String(options.body))
      attempts.push(requestId)
      if (attempts.length === 1) return Response.json({ error:'Unconfirmed write' },{ status:503 })
    }
    return Response.json({ workspace:'campus',requests:[],availability:[],discovery:[] })
  }))
  history.replaceState(null,'','/#create/quick-help')
  let app = render(<App />)
  act(() => mocks.notify('SIGNED_IN',session))
  fireEvent.change(await screen.findByLabelText('Request title'),{ target:{ value:'Review a type error' } })
  fireEvent.change(screen.getByLabelText('What did you try?'),{ target:{ value:'I checked the input types.' } })
  fireEvent.change(screen.getByLabelText('Topic or skill'),{ target:{ value:'TypeScript' } })
  fireEvent.change(screen.getByLabelText('Available from (Dhaka time)'),{ target:{ value:'2099-01-01T12:00' } })
  fireEvent.change(screen.getByLabelText('Available until (Dhaka time)'),{ target:{ value:'2099-01-01T13:00' } })
  const submit = () => screen.getByRole<HTMLButtonElement>('button',{ name:'Post help request' })
  await waitFor(() => expect(submit().disabled).toBe(false))
  fireEvent.submit(submit().form!)
  await screen.findByText(/save could not be confirmed/)
  app.unmount()
  app = render(<App />)
  act(() => mocks.notify('SIGNED_IN',session))
  expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('Review a type error')
  await waitFor(() => expect(submit().disabled).toBe(false))
  fireEvent.submit(submit().form!)
  await waitFor(() => expect(attempts).toHaveLength(2))
  expect(attempts[0]).toBe(attempts[1])
  await screen.findByRole('heading',{ name:'Activity' })
})

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import App from '../App'
import { practiceCode } from './PracticeSignup'
import { emptyExchange } from '../lib/campusContract'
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

it('creates a profile, keeps account email private, and switches separately into the guest demo', async () => {
  const session = testSession('fake-test-session','Campus Student')
  session.user.email = '25-12345-1@student.aiub.edu'
  session.user.email_confirmed_at = new Date().toISOString()
  const userId = session.user.id
  mocks.signUp.mockResolvedValue({ data:{ session:null },error:null })
  mocks.verifyOtp.mockImplementation(async () => { mocks.notify('SIGNED_IN',session); return { data:{session},error:null } })
  mocks.signOut.mockImplementation(async () => { mocks.notify('SIGNED_OUT',null); return { error:null } })
  let profile: { id:string; name:string } | null = null
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options?: RequestInit) => {
    if (_url === '/api/quick-help') return Response.json({ workspace:'campus',requests:[],availability:[] })
    if (options?.method === 'POST') {
      const {command} = JSON.parse(String(options.body))
      if (command.type === 'profile') profile = { id:userId,name:command.name }
    }
    return Response.json({ profile,workspace:'campus',market:emptyExchange })
  }))
  render(<App />)
  fireEvent.click(await screen.findByRole('button',{name:'Create an account'}))
  fireEvent.change(screen.getByLabelText('Display name'),{target:{value:'Campus Student'}})
  const emailField = screen.getByPlaceholderText('25-12345-1@student.aiub.edu')
  fireEvent.change(emailField,{target:{value:'student@campus.example'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Test Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Create an account'}))
  await screen.findByRole('alert')
  expect(mocks.signUp).not.toHaveBeenCalled()
  fireEvent.change(emailField,{target:{value:session.user.email}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Test Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Create an account'}))
  await screen.findByRole('heading',{name:'Confirm your email'})
  expect(screen.queryByRole('heading',{name:'Set up your profile'})).toBeNull()
  fireEvent.change(screen.getByLabelText('Sign-up code'),{target:{value:'123456'}})
  fireEvent.click(screen.getByRole('button',{name:'Confirm your email'}))
  await screen.findByRole('heading',{name:'Set up your profile'})
  expect(mocks.verifyOtp).toHaveBeenCalledWith({email:session.user.email,token:'123456',type:'email'})
  expect((screen.getByLabelText('Display name') as HTMLInputElement).value).toBe('Campus Student')
  fireEvent.click(screen.getByRole('button',{name:'Join the skill exchange'}))
  await screen.findByRole('heading',{name:/Campus Student/})
  expect(screen.getByText('Campus Skill Exchange')).toBeTruthy()
  expect(screen.queryByText(session.user.email)).toBeNull()
  fireEvent.click(screen.getByRole('link',{name:'Open profile'}))
  await screen.findByText('AIUB student email verified')
  fireEvent.click(await screen.findByRole('link',{name:'Matching inspector'}))
  await screen.findByRole('heading',{name:'Engine & Demo'})
  expect(screen.queryByRole('button',{name:/Reset Demo Requests/})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Try Demo'}))
  await screen.findByRole('heading',{name:/Khaled/})
  fireEvent.click(screen.getByRole('button',{name:'Exit demo'}))
  await screen.findByRole('heading',{name:/Campus Student/})
  fireEvent.click(screen.getByRole('link',{name:'Open profile'}))
  fireEvent.click(await screen.findByRole('button',{name:'Sign out'}))
  await screen.findByRole('heading',{name:'Sign in'})
})

it('sends one normalized AIUB address to sign-up, code resend, and code confirmation', async () => {
  mocks.signUp.mockResolvedValue({ data:{ session:null },error:null })
  mocks.resend.mockResolvedValue({ error:null })
  mocks.verifyOtp.mockResolvedValue({ data:{ session:null },error:null })
  render(<App />)
  fireEvent.click(await screen.findByRole('button',{name:'Create an account'}))
  fireEvent.change(screen.getByLabelText('Display name'),{target:{value:'Campus Student'}})
  fireEvent.change(screen.getByPlaceholderText('25-12345-1@student.aiub.edu'),{target:{value:'25-12345-1@Student.AIUB.edu'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Test Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Create an account'}))
  await screen.findByRole('heading',{name:'Confirm your email'})
  const email = '25-12345-1@student.aiub.edu'
  expect(mocks.signUp).toHaveBeenCalledWith({ email,password:'Test Password 28',options:{ data:{ display_name:'Campus Student' } } })
  fireEvent.click(screen.getByRole('button',{name:'Resend code'}))
  await screen.findByText(/a new code was sent/)
  expect(mocks.resend).toHaveBeenCalledWith({ type:'signup',email })
  fireEvent.change(screen.getByLabelText('Sign-up code'),{target:{value:'654321'}})
  fireEvent.click(screen.getByRole('button',{name:'Confirm your email'}))
  await waitFor(() => expect(mocks.verifyOtp).toHaveBeenCalledWith({ email,token:'654321',type:'email' }))
})

it('signs in a confirmed showcase account without marking it as an AIUB student', async () => {
  const session = testSession('showcase-session','Khaled')
  session.user.email = 'khaled@loopswap.example'
  session.user.email_confirmed_at = new Date().toISOString()
  mocks.signInWithPassword.mockImplementation(async () => { mocks.notify('SIGNED_IN',session); return { data:{ session },error:null } })
  vi.stubGlobal('fetch',vi.fn(async (path: string) => Response.json(path === '/api/quick-help'
    ? { workspace:'showcase',requests:[],availability:[],discovery:[] }
    : { profile:{ id:session.user.id,name:'Khaled' },workspace:'showcase',market:emptyExchange })))
  render(<App />)
  fireEvent.change(await screen.findByLabelText('Email'),{target:{value:'khaled@loopswap.example'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Showcase Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
  await screen.findByRole('heading',{name:/Khaled/})
  expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email:'khaled@loopswap.example',password:'Showcase Password 28' })
  fireEvent.click(screen.getByRole('link',{name:'Open profile'}))
  await screen.findByText('Showcase demo account')
  expect(screen.queryByText('AIUB student email verified')).toBeNull()
  expect(await screen.findByRole('link',{name:'Demo Tools'})).toBeTruthy()
})

it('walks judges through a practice AIUB sign-up without contacting Supabase', async () => {
  render(<App />)
  fireEvent.click(await screen.findByRole('button',{name:'Practice sign-up'}))
  await screen.findByRole('heading',{name:'Create an account'})
  fireEvent.change(screen.getByLabelText('Display name'),{target:{value:'Judge Student'}})
  const emailField = screen.getByPlaceholderText('25-12345-1@student.aiub.edu')
  fireEvent.change(emailField,{target:{value:'judge@gmail.com'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Practice Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Create an account'}))
  expect((await screen.findByRole('alert')).textContent).toContain('@student.aiub.edu')
  fireEvent.change(emailField,{target:{value:'25-00000-1@Student.AIUB.edu'}})
  fireEvent.click(screen.getByRole('button',{name:'Create an account'}))
  await screen.findByRole('heading',{name:'Confirm your email'})
  expect(screen.getByText(/25-00000-1@student\.aiub\.edu/).textContent).toContain(practiceCode)
  fireEvent.change(screen.getByLabelText('Sign-up code'),{target:{value:'111111'}})
  fireEvent.click(screen.getByRole('button',{name:'Confirm your email'}))
  await screen.findByText(/That code is incorrect/)
  fireEvent.change(screen.getByLabelText('Sign-up code'),{target:{value:practiceCode}})
  fireEvent.click(screen.getByRole('button',{name:'Confirm your email'}))
  await screen.findByRole('heading',{name:'Set up your profile'})
  expect(screen.getByText('AIUB student email verified')).toBeTruthy()
  expect((screen.getByLabelText('Display name') as HTMLInputElement).value).toBe('Judge Student')
  fireEvent.click(screen.getByRole('button',{name:'Join the skill exchange'}))
  await screen.findByRole('heading',{name:/Khaled/})
  for (const call of [mocks.signUp,mocks.verifyOtp,mocks.resend,mocks.signInWithPassword]) expect(call).not.toHaveBeenCalled()
})

it('requests password recovery and accepts a replacement password after the recovery event', async () => {
  mocks.resetPasswordForEmail.mockResolvedValue({error:null})
  mocks.updateUser.mockResolvedValue({error:null})
  render(<App />)
  fireEvent.click(await screen.findByRole('button',{name:'Forgot password?'}))
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'student@campus.example'}})
  fireEvent.click(screen.getByRole('button',{name:'Send reset link'}))
  await screen.findByText(/check your email/)
  expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('student@campus.example',
    { redirectTo:location.origin + '/auth/recovery' })
  vi.stubGlobal('fetch', async () => Response.json({ profile:null,workspace:'campus',market:emptyExchange }))
  const session = testSession('fake-recovery-session')
  act(() => mocks.notify('PASSWORD_RECOVERY',session))
  fireEvent.change(screen.getByLabelText('New password'),{target:{value:'New Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Save password'}))
  await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({password:'New Password 28'}))
  await screen.findByRole('heading',{name:'Set up your profile'})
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

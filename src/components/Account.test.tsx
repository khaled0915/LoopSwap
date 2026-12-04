// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import App from '../App'
import { emptyExchange } from '../lib/campusContract'
import { uuid } from '../lib/skillExchange'

const mocks = vi.hoisted(() => ({
  notify: (_event: AuthChangeEvent, _session: Session | null) => {},
  signUp: vi.fn(), signInWithPassword: vi.fn(), signOut: vi.fn(), resetPasswordForEmail: vi.fn(), updateUser: vi.fn(),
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
  const userId = session.user.id
  mocks.signUp.mockImplementation(async () => { mocks.notify('SIGNED_IN',session); return { data:{session},error:null } })
  mocks.signOut.mockImplementation(async () => { mocks.notify('SIGNED_OUT',null); return { error:null } })
  let profile: { id:string; name:string } | null = null
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      const {command} = JSON.parse(String(options.body))
      if (command.type === 'profile') profile = { id:userId,name:command.name }
    }
    return Response.json({ profile,workspace:'campus',market:emptyExchange })
  }))
  render(<App />)
  fireEvent.click(await screen.findByRole('button',{name:'Create an account'}))
  fireEvent.change(screen.getByLabelText('Display name'),{target:{value:'Campus Student'}})
  fireEvent.change(screen.getByLabelText('Email'),{target:{value:'student@campus.example'}})
  fireEvent.change(screen.getByLabelText('Password'),{target:{value:'Test Password 28'}})
  fireEvent.click(screen.getByRole('button',{name:'Create an account'}))
  await screen.findByRole('heading',{name:'Set up your profile'})
  expect((screen.getByLabelText('Display name') as HTMLInputElement).value).toBe('Campus Student')
  fireEvent.click(screen.getByRole('button',{name:'Join the skill exchange'}))
  await screen.findByRole('heading',{name:'Swap rings'})
  expect(screen.getByText('Campus Skill Exchange')).toBeTruthy()
  expect(screen.queryByText('student@campus.example')).toBeNull()
  fireEvent.click(screen.getByRole('link',{name:'Engine & Demo'}))
  await screen.findByRole('heading',{name:'Engine & Demo'})
  expect(screen.queryByRole('button',{name:/Reset Demo Requests/})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'Try Demo'}))
  await screen.findByRole('button',{name:/Reset Demo Requests/})
  fireEvent.click(screen.getByRole('button',{name:'Exit demo'}))
  await screen.findByText('Campus Student')
  fireEvent.click(screen.getByRole('button',{name:'Sign out'}))
  await screen.findByRole('heading',{name:'Sign in'})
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

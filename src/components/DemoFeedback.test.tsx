// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../App'
import { seed } from '../lib/skillExchange'
import { ConnectionError, load, save, type Snapshot } from '../lib/supabase'

vi.mock('../lib/supabase', async importOriginal => ({
  ...await importOriginal<typeof import('../lib/supabase')>(),
  isSupabaseConfigured: true, load: vi.fn(), save: vi.fn(),
}))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); localStorage.clear() })

it('preserves the draft through an uncertain cloud write and reopens the exchange on reconnect', async () => {
  vi.stubGlobal('scrollTo', () => {})
  history.replaceState(null, '', '/#create/exchange')
  sessionStorage.setItem('loopswap.mode','guest')
  const snapshot = { revision: 1, market: seed() }
  let finishRead!: (snapshot: Snapshot) => void
  vi.mocked(load).mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve }))
    .mockResolvedValue(snapshot)
  vi.mocked(save).mockRejectedValueOnce(new ConnectionError('Failed to fetch'))
  render(<App />)
  expect(screen.getByRole('button', { name: 'Post swap request' })).toHaveProperty('disabled',true)
  await act(async () => finishRead(snapshot))
  expect(screen.getByText('Live DB')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Offered skill'), { target: { value: 'Testing' } })
  fireEvent.change(screen.getByLabelText('Requested skill'), { target: { value: 'Reviewing' } })
  fireEvent.click(screen.getByRole('button', { name: 'Post swap request' }))
  await screen.findByRole('button', { name: 'Reconnect to Supabase' })
  expect(screen.getByText('Local Fallback')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toContain('Cloud save could not be confirmed')
  await waitFor(() => expect(vi.mocked(load)).toHaveBeenCalledWith('Local demo', snapshot.market))
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }))
  expect(screen.queryByRole('alert')).toBeNull()
  expect((await screen.findByLabelText('Offered skill') as HTMLInputElement).value).toBe('Testing')
  fireEvent.click(screen.getByRole('button', { name: 'Reconnect to Supabase' }))
  await screen.findByRole('button', { name: 'Post swap request' })
  expect(screen.getByText('Live DB')).toBeTruthy()
  expect(screen.queryByText('Using local demo')).toBeNull()
  expect(vi.mocked(save)).toHaveBeenCalledTimes(1)
})

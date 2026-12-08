// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { QuickHelpAvailability } from '../lib/quickHelpContract'
import type { QuickHelpCommand } from '../lib/quickHelpContract'
import type { QuickHelpConnection } from '../lib/useQuickHelp'
import { QuickHelpAvailabilityForm } from './QuickHelpForms'

const listing: QuickHelpAvailability = {
  topic: 'data structure', courseCode: 'CSE201', meetingMode: 'online',
  availableFrom: new Date(Date.now() + 60 * 60_000).toISOString(),
  availableUntil: new Date(Date.now() + 26 * 60 * 60_000).toISOString(),
  helpMode: 'both', defaultRateBdt: 150, description: 'Finished with an A',
}

function harness(editing?: QuickHelpAvailability | null) {
  const sent: QuickHelpCommand[] = []
  const connection = {
    writable: true, busy: false, ready: true, error: '', readError: '',
    retry: () => {}, dismiss: () => {},
    dispatch: async (command: QuickHelpCommand) => { sent.push(command); return true },
  } as unknown as QuickHelpConnection
  render(<QuickHelpAvailabilityForm connection={connection} editing={editing} done={() => {}} />)
  return sent
}

describe('QuickHelpAvailabilityForm editing', () => {
  afterEach(cleanup)

  it('prefills an existing listing so re-saving never resets the mode or fee', async () => {
    const sent = harness(listing)
    expect(screen.getByLabelText(/Do you help for free or for a fee/)).toHaveProperty('value','both')
    expect(screen.getByLabelText(/Default session fee/)).toHaveProperty('value','150')
    expect(screen.getByLabelText(/Topic you can help with/)).toHaveProperty('value','data structure')
    expect(screen.getByLabelText(/Your expertise/)).toHaveProperty('value','Finished with an A')
    fireEvent.click(screen.getByRole('button',{ name: 'Update availability' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    const command = sent[0]
    if (command.type !== 'setAvailability') throw new Error('expected setAvailability')
    expect(command.availability).toMatchObject({
      topic: 'data structure', courseCode: 'CSE201', meetingMode: 'online',
      helpMode: 'both', defaultRateBdt: 150, description: 'Finished with an A',
    })
  })

  it('saves edits through the same composite key', async () => {
    const sent = harness(listing)
    fireEvent.change(screen.getByLabelText(/Default session fee/),{ target: { value: '200' } })
    fireEvent.click(screen.getByRole('button',{ name: 'Update availability' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    const command = sent[0]
    if (command.type !== 'setAvailability') throw new Error('expected setAvailability')
    expect(command.availability).toMatchObject({ topic: 'data structure', meetingMode: 'online', helpMode: 'both', defaultRateBdt: 200 })
  })

  it('keeps volunteer as the blank-form default for new listings', async () => {
    const sent = harness(null)
    const tomorrow = (hours: number) => {
      const value = new Date(Date.now() + hours * 60 * 60_000)
      return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0,16)
    }
    fireEvent.change(screen.getByLabelText(/Topic you can help with/),{ target: { value: 'sql' } })
    fireEvent.change(screen.getByLabelText(/Available from/),{ target: { value: tomorrow(1) } })
    fireEvent.change(screen.getByLabelText(/Available until/),{ target: { value: tomorrow(25) } })
    fireEvent.click(screen.getByRole('button',{ name: 'Save availability' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    const command = sent[0]
    if (command.type !== 'setAvailability') throw new Error('expected setAvailability')
    expect(command.availability).toMatchObject({ topic: 'sql', helpMode: 'volunteer', defaultRateBdt: null })
  })
})

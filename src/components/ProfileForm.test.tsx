// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyProfileDetails, type ProfileDetails, type ProfileUpdate } from '../lib/profileDetails'
import { aiubName } from '../lib/universities'
import { ProfileForm } from './ProfileForm'

function open(details: Partial<ProfileDetails> = {}) {
  const save = vi.fn(async (_change: ProfileUpdate) => true)
  render(<ProfileForm profile={{ id: 'student', name: 'Test Student', details: { ...emptyProfileDetails, ...details } }}
    save={save} writable fixedName={false} close={() => {}} />)
  return save
}
const place = () => screen.getByLabelText<HTMLSelectElement>('University (required)')
const choose = (value: string) => fireEvent.change(place(),{ target: { value } })
const submit = () => fireEvent.click(screen.getByRole('button',{ name: 'Save profile' }))
const saved = async (save: ReturnType<typeof open>) => {
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
  return save.mock.calls[0][0].details
}

describe('ProfileForm university', () => {
  afterEach(cleanup)

  it('asks where the student studies before saving', () => {
    const save = open()
    submit()
    expect(screen.getByRole('alert').textContent).toBe('Choose where you study.')
    choose('aiub')
    submit()
    expect(screen.getByRole('alert').textContent).toBe('Choose your faculty and academic program.')
    expect(save).not.toHaveBeenCalled()
  })

  it('offers the AIUB program list only to AIUB students', async () => {
    const save = open()
    expect(screen.queryByText('AIUB faculty and program (required)')).toBeNull()
    choose('aiub')
    fireEvent.click(screen.getByRole('button',{ name: /Search your faculty or program/ }))
    fireEvent.click(screen.getByRole('option',{ name: /Bachelor of Pharmacy/ }))
    submit()
    expect(await saved(save)).toMatchObject({ university: aiubName, program: 'Bachelor of Pharmacy' })
  })

  it('takes free text from students of another university', async () => {
    const save = open()
    choose('other')
    expect(screen.queryByText('AIUB faculty and program (required)')).toBeNull()
    fireEvent.change(screen.getByLabelText('University name'),{ target: { value: 'BRAC University' } })
    fireEvent.change(screen.getByLabelText('Department or program'),{ target: { value: 'Physics' } })
    submit()
    expect(await saved(save)).toMatchObject({ university: 'BRAC University', program: 'Physics' })
  })

  it('opens an older AIUB profile ready to save, with nothing lost', async () => {
    const save = open({ program: 'BA in English', faculty: 'Faculty of Arts and Social Sciences', teachSkills: ['writing'], studentId: '25-1' })
    expect(place().value).toBe('aiub')
    submit()
    expect(await saved(save)).toMatchObject({ university: aiubName, program: 'BA in English', teachSkills: ['writing'], studentId: '25-1' })
  })

  it('opens a saved profile from another university with its own values', () => {
    open({ university: 'University of Dhaka', program: 'BA in English' })
    expect(place().value).toBe('other')
    expect(screen.getByLabelText<HTMLInputElement>('University name').value).toBe('University of Dhaka')
    expect(screen.getByLabelText<HTMLInputElement>('Department or program').value).toBe('BA in English')
  })
})

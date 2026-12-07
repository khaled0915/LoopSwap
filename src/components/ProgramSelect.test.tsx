// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { aiubPrograms, facultyName, findProgram, programLabel, searchPrograms } from '../lib/aiubPrograms'
import { ProgramSelect } from './ProgramSelect'

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <>
    <ProgramSelect value={value} required onChange={entry => setValue(entry?.name ?? '')} />
    <output data-testid="selection">{value}</output>
  </>
}

const open = () => fireEvent.click(screen.getByRole('button', { name: /Search your faculty or program|BSc|Bachelor|BA in|Masters|Master|BSS|LL/ }))
const search = (query: string) => fireEvent.change(screen.getByLabelText('Search faculties and programs'), { target: { value: query } })

describe('AIUB program data', () => {
  it('covers all five faculties and finds programs by abbreviation', () => {
    expect(new Set(aiubPrograms.map(entry => entry.faculty)).size).toBe(5)
    expect(aiubPrograms.length).toBe(25)
    expect(searchPrograms('CSE')[0].name).toBe('BSc in Computer Science and Engineering')
    expect(searchPrograms('BBA')[0].name).toBe('Bachelor of Business Administration')
    expect(searchPrograms('English').some(entry => entry.name === 'BA in English')).toBe(true)
    expect(searchPrograms('Pharmacy')[0].name).toBe('Bachelor of Pharmacy')
    expect(searchPrograms('MSCS')[0].level).toBe('graduate')
    expect(findProgram('BSc in Computer Science and Engineering')?.faculty).toBe('FST')
    expect(programLabel('BSc in Computer Science and Engineering')).toBe('CSE')
    expect(programLabel('Unlisted legacy value')).toBe('Unlisted legacy value')
    expect(facultyName('FHLS')).toBe('Faculty of Health and Life Sciences')
  })
})

describe('ProgramSelect', () => {
  afterEach(cleanup)

  it('searches across faculties, selects a program, and reports it', () => {
    render(<Harness />)
    open()
    expect(screen.getByRole('dialog', { name: 'Choose your academic program' })).toBeTruthy()
    search('BBA')
    expect(screen.getByText('Faculty of Business Administration')).toBeTruthy()
    fireEvent.click(screen.getByRole('option', { name: /Bachelor of Business Administration/ }))
    expect(screen.getByTestId('selection').textContent).toBe('Bachelor of Business Administration')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Faculty of Business Administration · Undergraduate')).toBeTruthy()
  })

  it('finds programs in other faculties by name and abbreviation', () => {
    render(<Harness />)
    open()
    search('pharmacy')
    fireEvent.click(screen.getByRole('option', { name: /Bachelor of Pharmacy/ }))
    expect(screen.getByTestId('selection').textContent).toBe('Bachelor of Pharmacy')
  })

  it('supports keyboard selection and changing the program', () => {
    render(<Harness initial="BSc in Computer Science and Engineering" />)
    open()
    search('mechanical')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowDown' })
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' })
    expect(screen.getByTestId('selection').textContent).toBe('BSc in Mechanical Engineering')
    fireEvent.click(screen.getByRole('button', { name: 'Clear selected program' }))
    expect(screen.getByTestId('selection').textContent).toBe('')
  })

  it('shows an empty state for unknown searches and closes on escape', () => {
    render(<Harness />)
    open()
    search('astronomy')
    expect(screen.getByText('No matching program')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('selects a graduate program', () => {
    render(<Harness />)
    open()
    search('public health')
    fireEvent.click(screen.getByRole('option', { name: /Masters in Public Health/ }))
    expect(screen.getByTestId('selection').textContent).toBe('Masters in Public Health')
    expect(screen.getByText('Faculty of Health and Life Sciences · Graduate')).toBeTruthy()
  })
})

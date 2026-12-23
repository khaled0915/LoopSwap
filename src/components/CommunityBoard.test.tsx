// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from '../App'
import { communityCommand, communityDraft } from '../lib/communityInput'

vi.hoisted(() => { vi.stubEnv('VITE_SUPABASE_URL', '') })

const tab = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('link',{ name }))
const actAs = (name: string) => fireEvent.change(screen.getByRole('combobox',{ name:'Demo identity' }),{ target:{ value:name } })
const postId = '11111111-1111-4111-8111-111111111111'
const replyId = '22222222-2222-4222-8222-222222222222'

describe('community input validation', () => {
  it('normalizes drafts and rejects malformed input', () => {
    expect(communityDraft({ type: 'question', title: '  SQL join confusion  ', description: 'I do not understand joins.', category: 'Academic Course', courseName: ' Database Management ', courseCode: ' cse2101 ' }))
      .toEqual({ type: 'question', title: 'SQL join confusion', description: 'I do not understand joins.', category: 'Academic Course', courseName: 'Database Management', courseCode: 'cse2101' })
    expect(() => communityDraft({ type: 'poll', title: 'Valid title', description: 'Valid description', category: 'Other' })).toThrow('post type')
    expect(() => communityDraft({ type: 'question', title: 'Bad\0title', description: 'Valid description', category: 'Other' })).toThrow('control')
    expect(() => communityDraft({ type: 'question', title: 'Valid title', description: 'Valid description', category: 'Gossip' })).toThrow('category')
    expect(() => communityCommand({ type: 'createPost', postId: '00000000-0000-0000-0000-000000000000', post: {
      type: 'question', title: 'Valid title', description: 'Valid description', category: 'Other', courseName: null, courseCode: null,
    } })).toThrow('community ID')
    expect(() => communityCommand({ type: 'setHelpful', postId, replyId, helpful: 'true' })).toThrow('whether')
    expect(() => communityCommand({ type: 'pinPost', postId })).toThrow('Unknown')
  })

  it('requires a course name only for Academic Course posts', () => {
    const base = { type: 'question' as const, title: 'Valid title', description: 'Valid description' }
    expect(() => communityDraft({ ...base, category: 'Academic Course', courseName: null })).toThrow('course name')
    expect(() => communityDraft({ ...base, category: 'Academic Course', courseName: '  ' })).toThrow('course name')
    expect(communityDraft({ ...base, category: 'Academic Course', courseName: 'Database Management' }).courseName).toBe('Database Management')
    for (const category of ['Programming and Technology','Business and Finance','Languages and Writing',
        'General Discussion','Career and Professional Development','Mathematics and Science','Health and Life Sciences',
        'Engineering and Architecture','Design and Creativity','Marketing and Management','Research and Projects','Other'] as const) {
      expect(communityDraft({ ...base, category, courseName: null }).courseName).toBeNull()
    }
    expect(communityDraft({ ...base, category: 'Programming and Technology', courseName: 'Optional context' }).courseName).toBe('Optional context')
    expect(() => communityDraft({ ...base, category: 'Other', courseName: 'x'.repeat(81) })).toThrow('course name')
  })
})

describe('guest Community Board', () => {
  beforeEach(() => {
    history.replaceState(null,'','/')
    localStorage.clear()
    sessionStorage.clear()
    sessionStorage.setItem('loopswap.mode','guest')
    vi.stubGlobal('scrollTo',() => {})
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('posts, replies, accepts, reports activity, and protects Quick Help drafts', async () => {
    render(<App />)
    await screen.findByRole('heading',{ name:/Khaled/,level:1 })
    tab('Create')
    fireEvent.click(await screen.findByRole('button',{ name:'Ask Community' }))
    fireEvent.change(await screen.findByLabelText('Title'),{ target:{ value:'How do SQL joins work?' } })
    fireEvent.change(screen.getByLabelText('Details'),{ target:{ value:'I understand SELECT, but joins still confuse me.' } })
    fireEvent.change(screen.getByLabelText('Category'),{ target:{ value:'Academic Course' } })
    fireEvent.change(await screen.findByLabelText(/Course name/),{ target:{ value:'Database Management' } })
    fireEvent.change(screen.getByLabelText('Course code (optional)'),{ target:{ value:'CSC 2108' } })
    expect(screen.getByRole('region',{ name:'Community post preview' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{ name:'Post question' }))
    await screen.findByRole('button',{ name:'Get Direct Help' })
    expect(screen.getByText('CSE · Faculty of Science and Technology · AIUB (self-declared)')).toBeTruthy()
    const threadHash = location.hash
    expect(threadHash).toMatch(/^#explore\/community\//)
    expect(screen.getByText('unresolved')).toBeTruthy()

    fireEvent.click(screen.getByRole('button',{ name:'Get Direct Help' }))
    expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('How do SQL joins work?')
    expect(screen.getByLabelText<HTMLTextAreaElement>('What did you try?').value).toContain('joins still confuse me')
    expect(screen.getByLabelText<HTMLInputElement>('Topic or skill').value).toBe('Database Management')
    expect(screen.getByLabelText<HTMLInputElement>('Course (optional)').value).toBe('CSC 2108')
    expect(screen.getByRole('button',{ name:'Post help request' })).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Request title'),{ target:{ value:'Do not lose this draft' } })
    location.hash = threadHash
    await waitFor(() => expect(location.hash).toBe(threadHash))
    fireEvent.click(await screen.findByRole('button',{ name:'Get Direct Help' }))
    await screen.findByText('Replace your Quick Help draft?')
    expect(location.hash).toBe(threadHash)
    fireEvent.click(screen.getByRole('link',{ name:'Open my draft' }))
    expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('Do not lose this draft')

    location.hash = threadHash
    await waitFor(() => expect(location.hash).toBe(threadHash))
    fireEvent.click(await screen.findByRole('button',{ name:'Get Direct Help' }))
    fireEvent.click(await screen.findByRole('button',{ name:'Replace draft' }))
    expect((await screen.findByLabelText<HTMLInputElement>('Request title')).value).toBe('How do SQL joins work?')
    expect(screen.getByRole('button',{ name:'Post help request' })).toBeTruthy()
    expect(screen.queryByRole('heading',{ name:'Suggested helpers' })).toBeNull()

    location.hash = threadHash
    await waitFor(() => expect(location.hash).toBe(threadHash))
    actAs('Rafi')
    fireEvent.change(await screen.findByLabelText('Write a reply'),{ target:{ value:'Start with INNER JOIN and compare the keys in each table.' } })
    fireEvent.click(screen.getByRole('button',{ name:'Post reply' }))
    await screen.findByText('Start with INNER JOIN and compare the keys in each table.')
    expect(screen.getByText('BBA · Faculty of Business Administration · AIUB (self-declared)')).toBeTruthy()

    actAs('Khaled')
    fireEvent.click(await screen.findByRole('button',{ name:'Accept reply' }))
    await screen.findByText('Accepted')
    expect(screen.getByText('Replies (1)')).toBeTruthy()
    expect(screen.queryByLabelText('Write a reply')).toBeNull()

    tab('Activity')
    fireEvent.click(await screen.findByRole('link',{ name:'Community Board' }))
    expect(await screen.findByRole('heading',{ name:'My Posts (1)' })).toBeTruthy()
    expect(screen.getByText((_content,element) => element?.tagName === 'P' && !!element.textContent?.includes('1 replies') && element.textContent.includes('0 helpful'))).toBeTruthy()
    expect(screen.getByText('resolved')).toBeTruthy()
    actAs('Rafi')
    fireEvent.click(await screen.findByRole('link',{ name:'My Replies' }))
    expect(await screen.findByRole('heading',{ name:'My Replies (1)' })).toBeTruthy()
    expect(screen.getByText((_content,element) => element?.tagName === 'P' && !!element.textContent?.includes('1 replies') && element.textContent.includes('0 helpful'))).toBeTruthy()
    await waitFor(() => expect(localStorage.getItem('loopswap.community.guest.v1')).toContain('How do SQL joins work?'))
  })

  it('requires a course name only for Academic Course and preserves the draft across category switches', async () => {
    render(<App />)
    await screen.findByRole('heading',{ name:/Khaled/,level:1 })
    tab('Create')
    fireEvent.click(await screen.findByRole('button',{ name:'Ask Community' }))

    // Academic Course is the question default: the course name field is required.
    expect(await screen.findByLabelText(/Course name/)).toBeTruthy()
    fireEvent.change(await screen.findByLabelText('Title'),{ target:{ value:'How does normalization reduce redundancy?' } })
    fireEvent.change(screen.getByLabelText('Details'),{ target:{ value:'I do not understand why repeating groups are a problem.' } })
    fireEvent.click(screen.getByRole('button',{ name:'Post question' }))
    expect(await screen.findByText(/course name/i)).toBeTruthy()
    expect(location.hash).not.toMatch(/^#explore/)

    // Switching to a non-academic category hides the requirement and keeps the typed draft.
    fireEvent.change(screen.getByLabelText('Category'),{ target:{ value:'Business and Finance' } })
    expect(screen.queryByLabelText(/Course name/)).toBeNull()
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('How does normalization reduce redundancy?')
    expect(screen.getByLabelText<HTMLTextAreaElement>('Details').value).toContain('repeating groups')
    fireEvent.click(screen.getByRole('button',{ name:'Post question' }))
    await screen.findByRole('button',{ name:'Get Direct Help' })
    expect(location.hash).toMatch(/^#explore\/community\//)

    // Discussions accept every department-independent category without a course name.
    tab('Create')
    fireEvent.click(await screen.findByRole('button',{ name:'Start Discussion' }))
    expect(screen.queryByLabelText(/Course name/)).toBeNull()
    fireEvent.change(await screen.findByLabelText('Title'),{ target:{ value:'Best electives for entrepreneurs?' } })
    fireEvent.change(screen.getByLabelText('Details'),{ target:{ value:'Which electives helped you build a small business?' } })
    fireEvent.change(screen.getByLabelText('Category'),{ target:{ value:'Career and Professional Development' } })
    fireEvent.click(screen.getByRole('button',{ name:'Start discussion' }))
    await screen.findByText('active')
    expect(location.hash).toMatch(/^#explore\/community\//)
  })
})
